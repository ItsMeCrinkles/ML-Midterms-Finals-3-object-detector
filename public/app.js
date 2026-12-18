"use strict";

const $ = id => document.getElementById(id);
const controls = $("detector"), picker = $("photo"), preview = $("result");
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
let models = [], photo = null, busy = false, imageTicket = 0, currentImageName = "";
let cameraStream = null, cameraLoopId = null, cameraBusy = false, cameraFrameCanvas = null, cameraEpoch = 0;
let lastRunMeta = null;

function isSupportedImageFile(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "");
  const hasExt = /\.[a-z0-9]+$/i.test(name);
  if (type && !ALLOWED_IMAGE_TYPES.has(type)) return false;
  if (hasExt && !ALLOWED_IMAGE_EXT.test(name)) return false;
  return Boolean(type || ALLOWED_IMAGE_EXT.test(name));
}

function setNoObjectBanner(visible) {
  const banner = $("no-object-banner");
  if (banner) banner.hidden = !visible;
}

function setInferenceTime(ms) {
  const infEl = $("inference-time");
  if (!infEl) return;
  if (typeof ms === "number" && Number.isFinite(ms)) {
    infEl.textContent = `Inference time: ${ms.toFixed(1)} ms`;
  } else {
    infEl.textContent = "Inference time: —";
  }
}

function clearBatchSummary() {
  const el = $("batch-summary");
  if (!el) return;
  el.hidden = true;
  el.replaceChildren();
}

function renderBatchSummary(results) {
  const el = $("batch-summary");
  if (!el) return;
  el.replaceChildren();
  if (!results.length) {
    el.hidden = true;
    return;
  }
  const heading = document.createElement("h3");
  heading.textContent = `Batch results (${results.length} ${results.length === 1 ? "file" : "files"})`;
  const ul = document.createElement("ul");
  for (const item of results) {
    const li = document.createElement("li");
    const nameSpan = document.createElement("span");
    nameSpan.textContent = item.name;
    const outcomeSpan = document.createElement("span");
    if (item.error) {
      outcomeSpan.className = "batch-err";
      outcomeSpan.textContent = `Skipped: ${item.error}`;
    } else if (item.count === 0) {
      outcomeSpan.className = "batch-zero";
      outcomeSpan.textContent = `No object detected (0 objects, ${item.inferenceMs.toFixed(1)} ms)`;
    } else {
      const labelText = item.labels.length ? ` — ${item.labels.join(", ")}` : "";
      outcomeSpan.textContent = `${item.count} ${item.count === 1 ? "object" : "objects"}${labelText} (${item.inferenceMs.toFixed(1)} ms)`;
    }
    li.append(nameSpan, outcomeSpan);
    ul.append(li);
  }
  el.append(heading, ul);
  el.hidden = false;
}

function clearRunState() {
  lastRunMeta = null;
  setNoObjectBanner(false);
  setInferenceTime(null);
  clearBatchSummary();
  const fbStatus = $("feedback-status");
  if (fbStatus) fbStatus.textContent = "";
}

function setBatchAndCameraDisabled(disabled) {
  const batchInput = $("batch-photos");
  const batchBtn = $("run-batch");
  const camToggle = $("camera-toggle");
  const camPersist = $("camera-persist");
  if (batchInput) batchInput.disabled = disabled || busy;
  if (batchBtn) batchBtn.disabled = disabled || busy || !(batchInput?.files?.length);
  if (camToggle) camToggle.disabled = disabled;
  if (camPersist) camPersist.disabled = disabled;
}

function lock() {
  const authLocked = Boolean(window.AppPersistence?.isAuthenticated && !window.AppPersistence.isAuthenticated());
  const blocked = authLocked || busy;
  controls.disabled = blocked || !models.length;
  picker.disabled = $("confidence").disabled = blocked;
  $("detect").disabled = blocked || !models.length || !photo;
  $("samples").querySelectorAll("button").forEach(button => { button.disabled = blocked; });
  setBatchAndCameraDisabled(authLocked || !models.length);
  const dlBtn = $("download-annotated");
  if (dlBtn) dlBtn.disabled = blocked || preview.hidden || !preview.width || !preview.height;
  const fbSubmit = $("feedback-submit");
  if (fbSubmit) fbSubmit.disabled = blocked;
}

const palette = ["#ffb323","#35dca1","#6cc5ff","#e98cff","#ff8e79"];
function color(label) {
  const preset = { phone: 0, mouse: 1, charger: 2 };
  const n = preset[label] ?? Array.from(label).reduce((sum, c) => sum + c.codePointAt(0), 0) % palette.length;
  return palette[n];
}

function drawFrameDetections(source, naturalWidth, naturalHeight, boxes) {
  $("list").replaceChildren();
  $("count").textContent = boxes.length + (boxes.length === 1 ? " object" : " objects");
  if (!naturalWidth || !naturalHeight) return;
  const ratio = Math.min(1, 1600 / Math.max(naturalWidth, naturalHeight));
  preview.width = Math.max(1, Math.round(naturalWidth * ratio));
  preview.height = Math.max(1, Math.round(naturalHeight * ratio));
  const ctx = preview.getContext("2d");
  ctx.drawImage(source, 0, 0, preview.width, preview.height);
  const sx = preview.width / naturalWidth, sy = preview.height / naturalHeight;
  const font = Math.max(15, Math.round(Math.max(preview.width, preview.height) / 35));
  ctx.font = "bold " + font + "px sans-serif"; ctx.lineWidth = Math.max(3, font / 5);
  for (const box of boxes) {
    const ink = color(box.label);
    const percent = Math.round(box.score * 100) + "%";
    const text = box.label + " " + percent;
    const x = box.left * sx, y = box.top * sy;
    ctx.strokeStyle = ink;
    ctx.strokeRect(x, y, (box.right - box.left) * sx, (box.bottom - box.top) * sy);
    const textWidth = ctx.measureText(text).width + 10;
    const tx = Math.max(0, Math.min(x, preview.width - textWidth));
    const ty = Math.max(0, y - font - 7);
    ctx.fillStyle = ink; ctx.fillRect(tx, ty, textWidth, font + 6);
    ctx.fillStyle = "#132c25"; ctx.fillText(text, tx + 5, ty + font);
    const li = document.createElement("li"), dot = document.createElement("span");
    dot.className = "dot"; dot.style.backgroundColor = ink;
    li.append(dot, document.createTextNode(box.label));
    if (models.length > 1) {
      const from = document.createElement("span"); from.className = "model-name"; from.textContent = box.model; li.append(from);
    }
    const score = document.createElement("strong"); score.textContent = percent; li.append(score);
    $("list").append(li);
  }
  lock();
}

function display(boxes) {
  if (!photo) {
    $("list").replaceChildren();
    $("count").textContent = "0 objects";
    lock();
    return;
  }
  drawFrameDetections(photo, photo.naturalWidth, photo.naturalHeight, boxes);
}

async function loadPhoto(url, description, isObjectURL = false, isSample = false) {
  const ticket = ++imageTicket;
  photo = null;
  lastRunMeta = null;
  preview.hidden = true;
  $("empty").hidden = false;
  setNoObjectBanner(false);
  setInferenceTime(null);
  clearBatchSummary();
  display([]);
  lock();
  try {
    const next = new Image(); next.src = url; await next.decode();
    if (ticket !== imageTicket) return;
    photo = next; preview.hidden = false; $("empty").hidden = true;
    currentImageName = description || "";
    $("file-name").textContent = description; display([]);
    $("status").textContent = "Photo ready. Select Detect objects.";
  } catch {
    if (ticket === imageTicket) {
      $("file-name").textContent = "JPG, PNG or WebP";
      $("status").textContent = isSample
        ? `Sample image not found (${url}). Place phone.jpg, mouse.jpg, and charger.jpg in public/examples/ or upload your own JPG, PNG, or WebP photo.`
        : "This image could not be opened or is corrupted. Choose a valid JPG, PNG, or WebP image.";
    }
  } finally {
    if (isObjectURL) URL.revokeObjectURL(url);
    lock();
  }
}

function resetResults() {
  lastRunMeta = null;
  setNoObjectBanner(false);
  setInferenceTime(null);
  clearBatchSummary();
  if (photo) { display([]); $("status").textContent = "Select Detect objects to apply this setting."; }
}

picker.addEventListener("change", () => {
  const file = picker.files[0];
  if (!file) return;
  if (!isSupportedImageFile(file)) {
    picker.value = "";
    photo = null;
    currentImageName = "";
    lastRunMeta = null;
    preview.hidden = true;
    $("empty").hidden = false;
    setNoObjectBanner(false);
    setInferenceTime(null);
    clearBatchSummary();
    display([]);
    $("file-name").textContent = "JPG, PNG or WebP";
    $("status").textContent = `Unsupported file type (${file.name || file.type || "unknown"}). Please select a JPG, PNG, or WebP image.`;
    lock();
    return;
  }
  loadPhoto(URL.createObjectURL(file), file.name, true, false);
});
controls.addEventListener("change", resetResults);
$("confidence").addEventListener("input", () => {
  $("threshold").textContent = $("confidence").value + "%"; resetResults();
});

async function persistDetectionRun({ modelName, threshold, inferenceMs, detections, imageName = "", mode = "single" }) {
  lastRunMeta = null;
  if (!window.AppPersistence?.saveRun) return null;
  if (window.AppPersistence?.isAuthenticated && !window.AppPersistence.isAuthenticated()) return null;
  const list = Array.isArray(detections) ? detections : [];
  const count = list.length;
  const labels = [...new Set(list.map(d => d.label).filter(Boolean))];
  const payload = {
    model_name: modelName || "all",
    source_name: imageName || "upload",
    mode,
    confidence_threshold: Number(threshold ?? 0.25),
    inference_ms: Math.round(inferenceMs ?? 0),
    objects_count: count,
    object_count: count,
    no_object_detected: count === 0,
    summary_labels: labels.join(", "),
    detections: list,
    detections_json: list,
    image_name: imageName
  };
  try {
    const saved = await window.AppPersistence.saveRun(payload);
    const savedId = saved?.id || saved?.detection?.id || null;
    lastRunMeta = savedId ? {
      detection_id: savedId,
      model_name: payload.model_name,
      source_name: payload.source_name,
      summary_labels: payload.summary_labels
    } : null;
    return saved;
  } catch (err) {
    console.warn("Failed to persist detection:", err);
    lastRunMeta = null;
    return null;
  }
}

async function runDetectionOnSource(source, width, height, { modelName, threshold, sourceName, mode, persist, epoch }) {
  const selection = controls.value === "*" ? models : models.filter(m => m.id === controls.value);
  const startedAt = performance.now();
  const boxes = [];
  for (const model of selection) {
    if (epoch !== undefined && epoch !== cameraEpoch) return { boxes: [], inferenceMs: 0, aborted: true };
    boxes.push(...await Detector.run(source, model, threshold));
  }
  if (epoch !== undefined && epoch !== cameraEpoch) return { boxes: [], inferenceMs: 0, aborted: true };
  const inferenceMs = performance.now() - startedAt;
  boxes.sort((a, b) => b.score - a.score);
  preview.hidden = false;
  $("empty").hidden = true;
  drawFrameDetections(source, width, height, boxes);
  setInferenceTime(inferenceMs);
  setNoObjectBanner(boxes.length === 0);
  if (persist) {
    await persistDetectionRun({
      modelName, threshold, inferenceMs, detections: boxes, imageName: sourceName, mode
    });
  } else {
    lastRunMeta = null;
  }
  return { boxes, inferenceMs, aborted: false };
}

$("detect").addEventListener("click", async () => {
  if (busy) return;
  if (!photo) {
    $("status").textContent = "Please choose a JPG, PNG, or WebP photo before running detection.";
    lock();
    return;
  }
  stopCamera();
  lastRunMeta = null;
  setNoObjectBanner(false);
  setInferenceTime(null);
  clearBatchSummary();
  busy = true; lock(); display([]);
  const selection = controls.value === "*" ? models : models.filter(m => m.id === controls.value);
  const threshold = Number($("confidence").value) / 100;
  const startedAt = performance.now();
  try {
    const boxes = [];
    for (const model of selection) {
      $("status").textContent = "Running " + model.title + "…";
      boxes.push(...await Detector.run(photo, model, threshold));
    }
    const inferenceMs = performance.now() - startedAt;
    boxes.sort((a, b) => b.score - a.score);
    display(boxes);
    setInferenceTime(inferenceMs);
    setNoObjectBanner(boxes.length === 0);
    $("status").textContent = boxes.length
      ? `Detection complete (${boxes.length} ${boxes.length === 1 ? "object" : "objects"}, ${inferenceMs.toFixed(1)} ms).`
      : `No object detected above ${Math.round(threshold * 100)}% confidence (${inferenceMs.toFixed(1)} ms).`;
    await persistDetectionRun({
      modelName: controls.value === "*" ? "all" : controls.value,
      threshold, inferenceMs, detections: boxes, imageName: currentImageName, mode: "single"
    });
  } catch (e) {
    lastRunMeta = null;
    setNoObjectBanner(false);
    $("status").textContent = "Detection failed. Check the model file and runtime in Network. " + e.message;
  } finally { busy = false; lock(); }
});

$("download-annotated")?.addEventListener("click", () => {
  if (preview.hidden || !preview.width || !preview.height) return;
  const link = document.createElement("a");
  const baseName = (currentImageName || "detection").replace(/\.[^.]+$/, "");
  link.download = `${baseName}-annotated.png`;
  link.href = preview.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  link.remove();
});

$("feedback-submit")?.addEventListener("click", async () => {
  const statusEl = $("feedback-status");
  if (!window.AppPersistence?.sendFeedback) return;
  const issueType = $("feedback-type")?.value || "wrong_label";
  const details = ($("feedback-notes")?.value || "").trim();
  const payload = {
    detection_id: lastRunMeta?.detection_id || null,
    model_name: lastRunMeta?.model_name || (controls.value === "*" ? "all" : controls.value),
    source_name: lastRunMeta?.source_name || currentImageName || "webcam",
    issue_type: issueType,
    details
  };
  try {
    const saved = await window.AppPersistence.sendFeedback(payload);
    if ($("feedback-notes")) $("feedback-notes").value = "";
    if (statusEl) {
      if (!saved) {
        statusEl.textContent = "Sign in to submit feedback.";
      } else {
        const linkedId = saved.detection_id || payload.detection_id;
        const linkNote = linkedId ? ` (linked to detection ${linkedId})` : " (no saved detection linked)";
        statusEl.textContent = window.AppPersistence.isGuest?.()
          ? `Feedback saved locally in Guest mode${linkNote}.`
          : `Feedback submitted${linkNote}.`;
      }
    }
  } catch (err) {
    if (statusEl) statusEl.textContent = "Feedback failed: " + err.message;
  }
});

$("batch-photos")?.addEventListener("change", () => setBatchAndCameraDisabled(!models.length));

$("run-batch")?.addEventListener("click", async () => {
  if (busy || !models.length) return;
  const files = Array.from($("batch-photos")?.files || []);
  if (!files.length) {
    $("status").textContent = "Select one or more JPG, PNG, or WebP images before running batch detection.";
    lock();
    return;
  }
  stopCamera();
  lastRunMeta = null;
  setNoObjectBanner(false);
  setInferenceTime(null);
  clearBatchSummary();
  busy = true; lock();
  const threshold = Number($("confidence").value) / 100;
  const modelName = controls.value === "*" ? "all" : controls.value;
  let totalObjects = 0;
  let succeeded = 0;
  let failed = 0;
  let lastValidCount = null;
  const batchResults = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      $("status").textContent = `Batch ${i + 1}/${files.length}: ${file.name}…`;
      if (!isSupportedImageFile(file)) {
        failed += 1;
        batchResults.push({ name: file.name, error: "Unsupported file type (use JPG, PNG, or WebP)" });
        renderBatchSummary(batchResults);
        continue;
      }
      const url = URL.createObjectURL(file);
      try {
        const img = new Image(); img.src = url; await img.decode();
        photo = img; currentImageName = file.name; $("file-name").textContent = file.name;
        const { boxes, inferenceMs } = await runDetectionOnSource(img, img.naturalWidth, img.naturalHeight, {
          modelName, threshold, sourceName: file.name, mode: "batch", persist: true
        });
        succeeded += 1;
        totalObjects += boxes.length;
        lastValidCount = boxes.length;
        batchResults.push({
          name: file.name,
          count: boxes.length,
          inferenceMs,
          labels: [...new Set(boxes.map(b => b.label).filter(Boolean))]
        });
      } catch (fileErr) {
        failed += 1;
        const detail = fileErr?.message && !/decode/i.test(fileErr.message)
          ? fileErr.message
          : "Corrupt or unreadable image";
        batchResults.push({ name: file.name, error: detail });
      } finally {
        URL.revokeObjectURL(url);
        renderBatchSummary(batchResults);
      }
    }
    if (succeeded === 0) {
      setNoObjectBanner(false);
      $("status").textContent = `Batch finished with errors: all ${failed} selected ${failed === 1 ? "file was" : "files were"} unsupported or unreadable. Choose valid JPG, PNG, or WebP images.`;
    } else {
      setNoObjectBanner(lastValidCount === 0);
      const skipNote = failed ? `, ${failed} skipped` : "";
      $("status").textContent = `Batch complete (${succeeded}/${files.length} images processed, ${totalObjects} objects${skipNote}).`;
    }
  } catch (e) {
    setNoObjectBanner(false);
    $("status").textContent = "Batch detection failed: " + e.message;
  } finally { busy = false; lock(); }
});

function captureVideoFrame(video) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return null;
  if (!cameraFrameCanvas) cameraFrameCanvas = document.createElement("canvas");
  if (cameraFrameCanvas.width !== w || cameraFrameCanvas.height !== h) {
    cameraFrameCanvas.width = w; cameraFrameCanvas.height = h;
  }
  const ctx = cameraFrameCanvas.getContext("2d");
  ctx.drawImage(video, 0, 0, w, h);
  return { frame: cameraFrameCanvas, width: w, height: h };
}

function stopStreamTracks(stream) {
  if (!stream || typeof stream.getTracks !== "function") return;
  stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
}

function stopCamera() {
  cameraEpoch += 1; cameraBusy = false;
  if (cameraLoopId) { clearTimeout(cameraLoopId); cameraLoopId = null; }
  stopStreamTracks(cameraStream); cameraStream = null;
  document.querySelectorAll("video").forEach(video => {
    stopStreamTracks(video.srcObject);
    try { video.pause(); } catch {}
    video.srcObject = null; video.hidden = true;
  });
  const toggle = $("camera-toggle");
  if (toggle) toggle.textContent = "Start camera";
}

function formatCameraError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission denied. Allow camera access in your browser settings and select Start camera to try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera device was found. Connect a camera or upload a JPG, PNG, or WebP image instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Camera is currently busy or unavailable. Close other apps using the camera and try again.";
  }
  return "Camera unavailable: " + (err?.message || name || "Unknown error") + ". You can still upload images.";
}

async function cameraTick(epoch = cameraEpoch) {
  const video = $("camera-feed");
  if (epoch !== cameraEpoch || !cameraStream || !video || video.hidden) return;
  if (!cameraBusy && video.readyState >= 2 && models.length) {
    cameraBusy = true;
    try {
      const snap = captureVideoFrame(video);
      if (snap && epoch === cameraEpoch) {
        const threshold = Number($("confidence").value) / 100;
        const modelName = controls.value === "*" ? "all" : controls.value;
        const saveSnapshot = Boolean($("camera-persist")?.checked);
        const { boxes, inferenceMs, aborted } = await runDetectionOnSource(
          snap.frame, snap.width, snap.height,
          { modelName, threshold, sourceName: "webcam", mode: "camera", persist: saveSnapshot, epoch }
        );
        if (!aborted && epoch === cameraEpoch) {
          if (saveSnapshot) $("camera-persist").checked = false;
          $("status").textContent = boxes.length
            ? `Live camera (${Math.round(inferenceMs)} ms) — ${boxes.length} ${boxes.length === 1 ? "object" : "objects"}`
            : `Live camera (${Math.round(inferenceMs)} ms) — No object detected`;
        }
      }
    } catch (e) {
      if (epoch === cameraEpoch) $("status").textContent = "Camera inference error: " + e.message;
    } finally { cameraBusy = false; }
  }
  if (epoch === cameraEpoch && cameraStream) cameraLoopId = setTimeout(() => cameraTick(epoch), 350);
}

$("camera-toggle")?.addEventListener("click", async () => {
  if (cameraStream) { stopCamera(); $("status").textContent = "Camera stopped."; lock(); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    $("status").textContent = "Camera API is not supported in this browser. Upload a JPG, PNG, or WebP image instead.";
    lock();
    return;
  }
  clearBatchSummary();
  const epoch = ++cameraEpoch;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (epoch !== cameraEpoch) { stopStreamTracks(stream); return; }
    cameraStream = stream;
    const video = $("camera-feed");
    video.srcObject = stream; video.hidden = false;
    await video.play();
    if (epoch !== cameraEpoch) { stopCamera(); return; }
    $("camera-toggle").textContent = "Stop camera";
    $("status").textContent = "Camera live…";
    lock();
    cameraTick(epoch);
  } catch (e) {
    stopCamera();
    $("status").textContent = formatCameraError(e);
    lock();
  }
});

window.AppCamera = { stop: stopCamera };
window.AppDetector = { syncControls: lock, clearRunState };

async function start() {
  try {
    if (!globalThis.ort) throw new Error("Browser runtime missing from /vendor/.");
    ort.env.wasm.wasmPaths = "/vendor/"; ort.env.wasm.numThreads = 1;
    const response = await fetch("/api/models");
    if (!response.ok) throw new Error("The model list could not be loaded.");
    models = await response.json();
    if (!Array.isArray(models) || !models.length) throw new Error("The model list is empty.");
    if (models.length > 1) controls.add(new Option("All listed detectors", "*"));
    for (const m of models) controls.add(new Option(m.title, m.id));
    $("status").textContent = "Choose a photo or try a sample.";
    const res = await fetch("/samples.json");
    if (res.ok) for (const sample of await res.json()) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = sample.title;
      button.onclick = () => { picker.value = ""; loadPhoto(sample.file, sample.description, false, true); };
      $("samples").append(button);
    }
  } catch (e) { $("status").textContent = e.message; }
  lock();
}
start();
