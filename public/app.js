"use strict";

const $ = id => document.getElementById(id);
const controls = $("detector"), picker = $("photo"), preview = $("result");
let models = [], photo = null, busy = false, imageTicket = 0, currentImageName = "";
let cameraStream = null, cameraLoopId = null, cameraBusy = false, cameraFrameCanvas = null, cameraEpoch = 0;
let lastRunMeta = null;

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
  controls.disabled = busy || !models.length;
  picker.disabled = $("confidence").disabled = busy;
  $("detect").disabled = busy || !models.length || !photo;
  $("samples").querySelectorAll("button").forEach(button => button.disabled = busy);
  setBatchAndCameraDisabled(!models.length);
  const dlBtn = $("download-annotated");
  if (dlBtn) dlBtn.disabled = busy || preview.hidden || !preview.width || !preview.height;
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

async function loadPhoto(url, description, isObjectURL = false) {
  const ticket = ++imageTicket;
  photo = null; preview.hidden = true; $("empty").hidden = false; display([]); lock();
  try {
    const next = new Image(); next.src = url; await next.decode();
    if (ticket !== imageTicket) return;
    photo = next; preview.hidden = false; $("empty").hidden = true;
    currentImageName = description || "";
    $("file-name").textContent = description; display([]);
    $("status").textContent = "Photo ready. Select Detect objects.";
  } catch {
    if (ticket === imageTicket) $("status").textContent = "This image could not be opened. Choose a JPG, PNG or WebP.";
  } finally {
    if (isObjectURL) URL.revokeObjectURL(url);
    lock();
  }
}

function resetResults() {
  if (photo) { display([]); $("status").textContent = "Select Detect objects to apply this setting."; }
}

picker.addEventListener("change", () => {
  const file = picker.files[0];
  if (file) loadPhoto(URL.createObjectURL(file), file.name, true);
});
controls.addEventListener("change", resetResults);
$("confidence").addEventListener("input", () => {
  $("threshold").textContent = $("confidence").value + "%"; resetResults();
});

async function persistDetectionRun({ modelName, threshold, inferenceMs, detections, imageName = "", mode = "single" }) {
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
    lastRunMeta = {
      detection_id: saved?.id || saved?.detection?.id || null,
      model_name: payload.model_name,
      source_name: payload.source_name,
      summary_labels: payload.summary_labels
    };
    return saved;
  } catch (err) {
    console.warn("Failed to persist detection:", err);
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
  const infEl = $("inference-time");
  if (infEl) infEl.textContent = `Inference time: ${inferenceMs.toFixed(1)} ms`;
  if (persist) {
    await persistDetectionRun({
      modelName, threshold, inferenceMs, detections: boxes, imageName: sourceName, mode
    });
  }
  return { boxes, inferenceMs, aborted: false };
}

$("detect").addEventListener("click", async () => {
  if (busy || !photo) return;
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
    boxes.sort((a, b) => b.score - a.score); display(boxes);
    const infEl = $("inference-time");
    if (infEl) infEl.textContent = `Inference time: ${inferenceMs.toFixed(1)} ms`;
    $("status").textContent = boxes.length ? "Detection complete." : "No objects met this threshold.";
    await persistDetectionRun({
      modelName: controls.value === "*" ? "all" : controls.value,
      threshold, inferenceMs, detections: boxes, imageName: currentImageName, mode: "single"
    });
  } catch (e) {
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
      statusEl.textContent = saved
        ? (window.AppPersistence.isGuest?.() ? "Feedback saved locally (Guest)." : "Feedback submitted.")
        : "Sign in to submit feedback.";
    }
  } catch (err) {
    if (statusEl) statusEl.textContent = "Feedback failed: " + err.message;
  }
});

$("batch-photos")?.addEventListener("change", () => setBatchAndCameraDisabled(!models.length));

$("run-batch")?.addEventListener("click", async () => {
  const files = Array.from($("batch-photos")?.files || []);
  if (busy || !files.length || !models.length) return;
  stopCamera();
  busy = true; lock();
  const threshold = Number($("confidence").value) / 100;
  const modelName = controls.value === "*" ? "all" : controls.value;
  let totalObjects = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      $("status").textContent = `Batch ${i + 1}/${files.length}: ${file.name}…`;
      const url = URL.createObjectURL(file);
      try {
        const img = new Image(); img.src = url; await img.decode();
        photo = img; currentImageName = file.name; $("file-name").textContent = file.name;
        const { boxes } = await runDetectionOnSource(img, img.naturalWidth, img.naturalHeight, {
          modelName, threshold, sourceName: file.name, mode: "batch", persist: true
        });
        totalObjects += boxes.length;
      } finally { URL.revokeObjectURL(url); }
    }
    $("status").textContent = `Batch complete (${files.length} images, ${totalObjects} objects).`;
  } catch (e) {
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
          $("status").textContent = `Live camera (${Math.round(inferenceMs)} ms) — ${boxes.length} objects`;
        }
      }
    } catch (e) {
      if (epoch === cameraEpoch) $("status").textContent = "Camera inference error: " + e.message;
    } finally { cameraBusy = false; }
  }
  if (epoch === cameraEpoch && cameraStream) cameraLoopId = setTimeout(() => cameraTick(epoch), 350);
}

$("camera-toggle")?.addEventListener("click", async () => {
  if (cameraStream) { stopCamera(); $("status").textContent = "Camera stopped."; return; }
  if (!navigator.mediaDevices?.getUserMedia) { $("status").textContent = "Camera API not supported in this browser."; return; }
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
    cameraTick(epoch);
  } catch (e) {
    stopCamera();
    $("status").textContent = "Camera permission denied or unavailable: " + e.message;
  }
});

window.AppCamera = { stop: stopCamera };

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
      button.onclick = () => { picker.value = ""; loadPhoto(sample.file, sample.description); };
      $("samples").append(button);
    }
  } catch (e) { $("status").textContent = e.message; }
  lock();
}
start();
