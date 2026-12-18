// public/ui-bridge.js
import { apiClient } from './apiClient.js';

const GUEST_KEY = 'cv_guest_session_v1';
const GUEST_HISTORY_KEY = 'cv_guest_detections_v1';
const GUEST_FEEDBACK_KEY = 'cv_guest_feedback_v1';

const DEFAULT_MODELS = [
  { id: 'phone', title: 'Phone Detector', classes: ['phone'], inputSize: '320x320 ONNX' },
  { id: 'mouse', title: 'Mouse Detector', classes: ['mouse'], inputSize: '320x320 ONNX' },
  { id: 'charger', title: 'Charger Detector', classes: ['charger'], inputSize: '320x320 ONNX' }
];

const MODEL_EVALUATION_META = {
  phone: {
    code: 'M1',
    runName: 'phone_1cls',
    label: 'phone',
    dataset: 'Roboflow ehjun-7e7tb/phone-qywmy v1 (CC BY 4.0)',
    splits: '443 train / 35 val / 25 test (503 usable images; 681 boxes)',
    valImages: '35 images',
    architecture: 'YOLOv8n 1-cls (Ultralytics 8.3.203, 320x320 ONNX, WASM 1 thread)',
    limitations: 'Conservative recall at higher thresholds; held-out test split (25 images) pending evaluation.',
    precision: '0.97440',
    recall: '0.91111',
    f1: '0.94170',
    map50: '0.95365',
    map50_95: '0.83316'
  },
  mouse: {
    code: 'M2',
    runName: 'mouse_1cls',
    label: 'mouse',
    dataset: 'Roboflow tang-wei-lunproject/computermouse-qic0b v25 (CC BY 4.0)',
    splits: '1,198 train / 300 val / no test folder (1,498 usable images; 1,636 boxes)',
    valImages: '300 images',
    architecture: 'YOLOv8n 1-cls (Ultralytics 8.3.203, 320x320 ONNX, WASM 1 thread)',
    limitations: 'No held-out test split in source export; higher validation losses on cluttered scenes.',
    precision: '0.93484',
    recall: '0.93167',
    f1: '0.93323',
    map50: '0.97117',
    map50_95: '0.77815'
  },
  charger: {
    code: 'M3',
    runName: 'charger_1cls',
    label: 'charger',
    dataset: 'Roboflow mutiara-ramadhani-endyy/charger-ow0ka v1 (CC BY 4.0)',
    splits: '34 train / 10 val / 6 test (50 usable images; 51 boxes)',
    valImages: '10 images',
    architecture: 'YOLOv8n 1-cls (Ultralytics 8.3.203, 320x320 ONNX, WASM 1 thread)',
    limitations: 'Small validation split (10 images) makes validation mAP optimistic; held-out test evaluation pending.',
    precision: '0.98919',
    recall: '1.00000',
    f1: '0.99457',
    map50: '0.99500',
    map50_95: '0.77462'
  }
};

let currentUser = null;
let currentSessionMode = 'signed_out'; // 'signed_out' | 'guest' | 'authenticated'

function injectStyles() {
  if (document.getElementById('cv-auth-gate-styles')) return;
  const style = document.createElement('style');
  style.id = 'cv-auth-gate-styles';
  style.textContent = `
    #app-shell-bar {
      position: sticky;
      top: 0;
      z-index: 60;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 12px;
      padding: 10px 18px;
      background: #10392f;
      color: #ffffff;
      font-family: system-ui, -apple-system, sans-serif;
      border-bottom: 1px solid rgba(255, 255, 255, 0.14);
    }
    .cv-bar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      font-size: 0.9rem;
      justify-self: start;
    }
    .cv-tabs {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px;
      justify-self: center;
    }
    .cv-tabs[hidden],
    .cv-session[hidden],
    #cv-auth-gate[hidden] {
      display: none;
    }
    .cv-session {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-self: end;
      font-size: 0.85rem;
    }
    .cv-pill {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: #f4f7f5;
      color: #10392f;
      font: 600 0.84rem/1 system-ui, -apple-system, sans-serif;
      padding: 7px 12px;
      border-radius: 6px;
      cursor: pointer;
    }
    .cv-pill.is-active {
      background: #cfe8dc;
      border-color: #cfe8dc;
      color: #10392f;
    }
    .cv-pill:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    #cv-workspace-wrap.is-auth-locked {
      filter: blur(8px) saturate(0.8);
      transform: scale(1.01);
      pointer-events: none;
      user-select: none;
    }
    #cv-auth-gate {
      position: fixed;
      inset: 54px 0 0 0;
      z-index: 50;
      display: grid;
      place-items: center;
      padding: 24px;
      background: rgba(16, 57, 47, 0.34);
      backdrop-filter: blur(6px);
    }
    .cv-auth-card {
      width: min(100%, 420px);
      background: #ffffff;
      color: #132c25;
      border: 1px solid #d5ddd8;
      border-radius: 12px;
      padding: 26px 24px;
      box-shadow: 0 22px 50px rgba(16, 57, 47, 0.28);
      display: grid;
      gap: 12px;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .cv-auth-tag {
      justify-self: start;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #10392f;
      background: #e5f1ea;
      padding: 4px 10px;
      border-radius: 999px;
    }
    .cv-auth-card h2 { margin: 0; font-size: 1.35rem; color: #10392f; }
    .cv-auth-card p { margin: 0; font-size: 0.88rem; color: #52645d; }
    .cv-auth-card input {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid #c9d4ce;
      border-radius: 8px;
      font: inherit;
      color: #132c25;
      background: #f7f9f8;
    }
    .cv-auth-card input:focus {
      outline: 2px solid #1f6b52;
      outline-offset: 1px;
      background: #ffffff;
    }
    .cv-auth-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 4px;
    }
    .cv-btn-primary, .cv-btn-secondary, .cv-btn-guest {
      padding: 10px 14px;
      border-radius: 8px;
      font: 600 0.9rem/1.1 system-ui, -apple-system, sans-serif;
      cursor: pointer;
      border: 1px solid #10392f;
    }
    .cv-btn-primary { background: #10392f; color: #ffffff; }
    .cv-btn-secondary { background: #ffffff; color: #10392f; }
    .cv-btn-guest { background: #e8f3ed; color: #10392f; }
    #cv-gate-msg { min-height: 1.2em; font-size: 0.84rem; color: #b91c1c; }
    .cv-banner {
      margin: 12px auto 0;
      max-width: 1100px;
      padding: 10px 14px;
      border-radius: 8px;
      background: #eef6f1;
      border: 1px solid #bfd8ca;
      color: #10392f;
      font-size: 0.88rem;
    }
    .cv-kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      margin: 14px 0 18px;
    }
    .cv-kpi-card {
      background: #ffffff;
      border: 1px solid #d5ddd8;
      border-radius: 10px;
      padding: 14px 16px;
    }
    .cv-kpi-label { font-size: 0.78rem; color: #52645d; margin-bottom: 4px; }
    .cv-kpi-value { font-size: 1.45rem; font-weight: 700; color: #10392f; }
    .cv-model-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
    }
    .cv-model-card {
      background: #ffffff;
      border: 1px solid #d5ddd8;
      border-radius: 10px;
      padding: 16px;
    }
    .cv-model-card h3 { margin: 0 0 6px; color: #10392f; font-size: 1.05rem; }
    .cv-model-meta { font-size: 0.85rem; color: #3d524a; line-height: 1.45; }
    .cv-hist-controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin-bottom: 12px;
    }
    .cv-hist-controls input, .cv-hist-controls select {
      padding: 7px 10px;
      border: 1px solid #c9d4ce;
      border-radius: 6px;
      background: #ffffff;
      color: #132c25;
      font-size: 0.85rem;
    }
    .cv-note-banner {
      margin: 12px 0 16px;
      padding: 10px 14px;
      border-radius: 8px;
      background: #fff7e6;
      border: 1px solid #e6c27a;
      border-left: 4px solid #c27803;
      color: #5c3a00;
      font-size: 0.86rem;
      line-height: 1.45;
    }
    .cv-table-wrap {
      overflow: auto;
      max-inline-size: 100%;
      margin: 12px 0 20px;
      border: 1px solid #d5ddd8;
      border-radius: 10px;
      background: #ffffff;
      container-type: inline-size;
    }
    .cv-data-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 0.86rem;
      color: #132c25;
    }
    .cv-data-table caption {
      text-align: left;
      padding: 12px 14px 8px;
      font-weight: 700;
      font-size: 0.95rem;
      color: #10392f;
      background: #f6f9f7;
      border-bottom: 1px solid #d5ddd8;
    }
    .cv-data-table thead th {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      background: #10392f;
      color: #ffffff;
      text-align: left;
      padding: 9px 12px;
      font-weight: 600;
      white-space: nowrap;
    }
    .cv-data-table tbody th,
    .cv-data-table tbody td {
      padding: 9px 12px;
      border-bottom: 1px solid #e5ece7;
      text-align: left;
      vertical-align: top;
      font-variant-numeric: tabular-nums;
    }
    .cv-data-table tbody th {
      font-weight: 700;
      color: #10392f;
      background: #ffffff;
    }
    .cv-data-table tbody tr:last-child th,
    .cv-data-table tbody tr:last-child td {
      border-bottom: 0;
    }
    .cv-link-btn {
      padding: 4px 9px;
      border-radius: 5px;
      border: 1px solid #10392f;
      background: #eef6f1;
      color: #10392f;
      font: 600 0.78rem/1.2 system-ui, -apple-system, sans-serif;
      cursor: pointer;
    }
    .cv-link-btn:hover { background: #dceee4; }
    .cv-muted { color: #52645d; font-size: 0.84rem; }
    .cv-section-title { margin: 22px 0 8px; color: #10392f; font-size: 1.1rem; }
    .cv-details { margin-top: 16px; font-size: 0.85rem; }
    .cv-details summary { cursor: pointer; font-weight: 600; color: #10392f; }
    @container (width < 600px) {
      .cv-data-table,
      .cv-data-table thead,
      .cv-data-table tbody,
      .cv-data-table tr,
      .cv-data-table th,
      .cv-data-table td {
        display: block;
      }
      .cv-data-table thead { display: none; }
      .cv-data-table tbody tr {
        margin: 10px;
        border: 1px solid #d5ddd8;
        border-radius: 8px;
        overflow: hidden;
      }
      .cv-data-table tbody th {
        background: #eef6f1;
        border-bottom: 1px solid #d5ddd8;
      }
      .cv-data-table tbody td {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        border-bottom: 1px solid #eef2ef;
      }
      .cv-data-table tbody td::before {
        content: attr(data-label);
        font-weight: 600;
        color: #52645d;
        flex-shrink: 0;
      }
    }
  `;
  document.head.appendChild(style);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readGuestSession() {
  try {
    const raw = sessionStorage.getItem(GUEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeGuestSession() {
  const session = { id: 'guest', email: 'Guest', role: 'guest' };
  sessionStorage.setItem(GUEST_KEY, JSON.stringify(session));
  return session;
}

function clearGuestSession() {
  sessionStorage.removeItem(GUEST_KEY);
}

function readGuestList(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function appendGuestList(key, entry) {
  const next = [entry, ...readGuestList(key)].slice(0, 200);
  sessionStorage.setItem(key, JSON.stringify(next));
  return next;
}

function getDetectionCount(item) {
  if (typeof item?.object_count === 'number') return item.object_count;
  if (typeof item?.objects_count === 'number') return item.objects_count;
  if (Array.isArray(item?.detections_json)) return item.detections_json.length;
  if (Array.isArray(item?.detections)) return item.detections.length;
  return 0;
}

function filterHistoryItems(items, filters) {
  const query = (filters.query || '').trim().toLowerCase();
  const model = filters.model || 'all';
  const onlyNoObject = Boolean(filters.onlyNoObject);
  const fromDate = filters.fromDate ? new Date(`${filters.fromDate}T00:00:00`) : null;
  const toDate = filters.toDate ? new Date(`${filters.toDate}T23:59:59.999`) : null;

  return (items || []).filter((item) => {
    const itemModel = String(item?.model_name || 'all');
    const labels = String(item?.summary_labels || '');
    const source = String(item?.source_name || item?.image_name || '');
    const count = getDetectionCount(item);
    const isNoObject = Boolean(item?.no_object_detected) || count === 0;

    if (model !== 'all' && itemModel !== model) return false;
    if (onlyNoObject && !isNoObject) return false;
    if (fromDate || toDate) {
      const created = item?.created_at ? new Date(item.created_at) : null;
      if (!created || Number.isNaN(created.getTime())) return false;
      if (fromDate && created < fromDate) return false;
      if (toDate && created > toDate) return false;
    }
    if (query) {
      const hay = `${itemModel} ${labels} ${source} ${item?.mode || ''} ${item?.id || ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

function detectionsToCsv(items) {
  const headers = [
    'id', 'created_at', 'model_name', 'source_name', 'mode',
    'confidence_threshold', 'object_count', 'no_object_detected',
    'inference_ms', 'summary_labels'
  ];
  const lines = [headers.join(',')];
  for (const item of items) {
    lines.push([
      csvCell(item.id),
      csvCell(item.created_at),
      csvCell(item.model_name),
      csvCell(item.source_name || item.image_name || ''),
      csvCell(item.mode || 'single'),
      csvCell(item.confidence_threshold ?? ''),
      csvCell(getDetectionCount(item)),
      csvCell(Boolean(item.no_object_detected)),
      csvCell(item.inference_ms ?? 0),
      csvCell(item.summary_labels || '')
    ].join(','));
  }
  return lines.join('\n');
}

function buildReportHtml(items, feedback, filters) {
  const totalRuns = items.length;
  const totalObjects = items.reduce((sum, item) => sum + getDetectionCount(item), 0);
  const noObjRuns = items.filter((item) => Boolean(item.no_object_detected) || getDetectionCount(item) === 0).length;
  const avgMs = totalRuns
    ? Math.round(items.reduce((sum, item) => sum + Number(item.inference_ms || 0), 0) / totalRuns)
    : 0;
  const noObjRate = totalRuns ? ((noObjRuns / totalRuns) * 100).toFixed(1) : '0.0';
  const rows = items.map((item) => `
    <tr>
      <td>${escapeHtml(item.created_at || '')}</td>
      <td>${escapeHtml(item.model_name || 'all')}</td>
      <td>${escapeHtml(item.source_name || item.image_name || 'upload')}</td>
      <td>${getDetectionCount(item)}</td>
      <td>${escapeHtml(item.summary_labels || 'None')}</td>
      <td>${Number(item.inference_ms || 0)} ms</td>
    </tr>
  `).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Detection Summary Report</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 28px; color: #132c25; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border: 1px solid #d5ddd8; padding: 7px 9px; text-align: left; }
  th { background: #10392f; color: #fff; }
  @media print { .no-print { display: none; } }
</style></head><body>
  <div class="no-print" style="margin-bottom:14px;"><button onclick="window.print()">Print / Save as PDF</button></div>
  <h1>Object Detection Summary Report</h1>
  <p>Role: ${escapeHtml(currentSessionMode)} | Runs: ${totalRuns} | Objects: ${totalObjects} | Avg Latency: ${avgMs} ms | No-Object Rate: ${noObjRate}% | Feedback: ${(feedback || []).length}</p>
  <p>Filters: query="${escapeHtml(filters.query || '')}", model="${escapeHtml(filters.model || 'all')}", no-object-only=${Boolean(filters.onlyNoObject)}</p>
  <table><thead><tr><th>Timestamp</th><th>Model</th><th>Source</th><th>Count</th><th>Labels</th><th>Latency</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No matching records.</td></tr>'}</tbody></table>
</body></html>`;
}

function ensureShell() {
  injectStyles();
  if (document.getElementById('app-shell-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'app-shell-bar';
  bar.innerHTML = `
    <div class="cv-bar-left"><span aria-hidden="true">▣</span><span>ML Object Detector</span></div>
    <div class="cv-tabs" id="cv-nav-tabs" hidden>
      <button type="button" class="cv-pill" data-tab="dashboard">Dashboard</button>
      <button type="button" class="cv-pill is-active" data-tab="detector">Detector</button>
      <button type="button" class="cv-pill" data-tab="history">History</button>
      <button type="button" class="cv-pill" data-tab="analytics">Analytics</button>
      <button type="button" class="cv-pill" data-tab="models">Models</button>
      <button type="button" class="cv-pill" data-tab="users">Users</button>
    </div>
    <div class="cv-session" id="cv-session-controls" hidden>
      <span id="ui-auth-status">Checking auth...</span>
      <button id="ui-signout" class="cv-pill" type="button" hidden>Sign Out</button>
    </div>
  `;

  const banner = document.createElement('div');
  banner.id = 'cv-guest-banner';
  banner.className = 'cv-banner';
  banner.hidden = true;
  banner.textContent = 'Guest mode active: phone, mouse, and charger detections run locally in this tab. Sign in to sync with Supabase.';

  const panel = document.createElement('main');
  panel.id = 'ui-view-panel';
  panel.style.cssText = 'max-width:1100px;margin:16px auto;padding:0 16px;font-family:system-ui,sans-serif;';
  panel.hidden = true;

  const workspaceWrap = document.createElement('div');
  workspaceWrap.id = 'cv-workspace-wrap';
  workspaceWrap.className = 'is-auth-locked';

  const gate = document.createElement('div');
  gate.id = 'cv-auth-gate';
  gate.innerHTML = `
    <div class="cv-auth-card" role="dialog" aria-modal="true" aria-labelledby="cv-gate-title">
      <span class="cv-auth-tag">Computer vision lab</span>
      <h2 id="cv-gate-title">Sign in required</h2>
      <p>Log in with your account or continue as a guest to test the phone, mouse, and charger detectors.</p>
      <input id="ui-email" type="email" autocomplete="email" placeholder="Email" />
      <input id="ui-password" type="password" autocomplete="current-password" placeholder="Password" />
      <div class="cv-auth-actions">
        <button id="ui-signin" class="cv-btn-primary" type="button">Sign In</button>
        <button id="ui-signup" class="cv-btn-secondary" type="button">Sign Up</button>
      </div>
      <button id="ui-guest" class="cv-btn-guest" type="button">Continue as Guest</button>
      <div id="cv-gate-msg" role="status" aria-live="polite"></div>
    </div>
  `;

  document.body.prepend(bar);
  const existingChildren = Array.from(document.body.children).filter((el) => el !== bar && el !== gate);
  workspaceWrap.appendChild(banner);
  for (const el of existingChildren) workspaceWrap.appendChild(el);
  workspaceWrap.appendChild(panel);
  bar.insertAdjacentElement('afterend', workspaceWrap);
  workspaceWrap.insertAdjacentElement('afterend', gate);
}

function setActiveTab(tab) {
  if (currentSessionMode === 'signed_out') return;
  document.querySelectorAll('#cv-nav-tabs [data-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });

  const detectorMain = document.querySelector('#cv-workspace-wrap > main:not(#ui-view-panel)');
  const panel = document.getElementById('ui-view-panel');
  if (tab === 'detector') {
    if (detectorMain) detectorMain.hidden = false;
    panel.hidden = true;
    return;
  }
  if (detectorMain) detectorMain.hidden = true;
  panel.hidden = false;
  renderTab(tab).catch((err) => {
    panel.innerHTML = `<p style="color:#b91c1c;">Error: ${escapeHtml(err.message)}</p>`;
  });
}

function applyAuthGate() {
  const isAuth = currentSessionMode === 'authenticated' && Boolean(currentUser);
  const isGuest = currentSessionMode === 'guest';
  const unlocked = isAuth || isGuest;

  const tabs = document.getElementById('cv-nav-tabs');
  const sessionControls = document.getElementById('cv-session-controls');
  const gate = document.getElementById('cv-auth-gate');
  const workspaceWrap = document.getElementById('cv-workspace-wrap');
  const statusEl = document.getElementById('ui-auth-status');
  const signOutBtn = document.getElementById('ui-signout');
  const guestBanner = document.getElementById('cv-guest-banner');
  const usersTab = document.querySelector('#cv-nav-tabs [data-tab="users"]');

  if (tabs) tabs.hidden = !unlocked;
  if (sessionControls) sessionControls.hidden = !unlocked;
  if (gate) gate.hidden = unlocked;
  if (workspaceWrap) workspaceWrap.classList.toggle('is-auth-locked', !unlocked);
  if (guestBanner) guestBanner.hidden = !isGuest;
  if (usersTab) usersTab.hidden = !isAuth;

  if (statusEl) {
    statusEl.textContent = isAuth
      ? `Signed in: ${currentUser.email}`
      : isGuest
        ? 'Role: Guest'
        : 'Signed out';
  }
  if (signOutBtn) signOutBtn.hidden = !unlocked;

  document.querySelectorAll('#cv-nav-tabs .cv-pill').forEach((btn) => { btn.disabled = !unlocked; });
  if (!unlocked) {
    for (const id of ['detector', 'photo', 'batch-photos', 'run-batch', 'confidence', 'detect', 'camera-toggle', 'camera-persist', 'download-annotated', 'feedback-submit']) {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    }
    document.querySelectorAll('#samples button').forEach((btn) => { btn.disabled = true; });
  } else if (window.AppDetector?.syncControls) {
    window.AppDetector.syncControls();
  } else {
    for (const id of ['detector', 'photo', 'batch-photos', 'confidence', 'camera-toggle', 'camera-persist', 'feedback-submit']) {
      const el = document.getElementById(id);
      if (el) el.disabled = false;
    }
    document.querySelectorAll('#samples button').forEach((btn) => { btn.disabled = false; });
  }

  if (unlocked) {
    setActiveTab('detector');
  } else {
    window.AppCamera?.stop?.();
    window.AppDetector?.clearRunState?.();
    const detectorMain = document.querySelector('#cv-workspace-wrap > main:not(#ui-view-panel)');
    const panel = document.getElementById('ui-view-panel');
    if (detectorMain) detectorMain.hidden = false;
    if (panel) { panel.hidden = true; panel.innerHTML = ''; }
  }
}

async function fetchModelsSafe() {
  try {
    const res = await fetch('/api/models');
    if (!res.ok) return DEFAULT_MODELS;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.models || []);
    return list.length ? list : DEFAULT_MODELS;
  } catch {
    return DEFAULT_MODELS;
  }
}

async function renderTab(tab) {
  const panel = document.getElementById('ui-view-panel');
  const isAuth = currentSessionMode === 'authenticated' && Boolean(currentUser);

  if (tab === 'dashboard') {
    const [modelsList, detections, feedback] = await Promise.all([
      fetchModelsSafe(),
      isAuth ? apiClient.listDetections({ limit: 200 }).catch(() => []) : Promise.resolve(readGuestList(GUEST_HISTORY_KEY)),
      isAuth ? apiClient.listFeedback().catch(() => []) : Promise.resolve(readGuestList(GUEST_FEEDBACK_KEY))
    ]);

    const cards = modelsList.map((m) => {
      const classes = Array.isArray(m.classes) ? [...new Set(m.classes)] : [m.id];
      return `
        <article class="cv-model-card">
          <h3>${escapeHtml(m.title || m.id)}</h3>
          <div class="cv-model-meta">
            <div><strong>Classes:</strong> ${escapeHtml(classes.join(', ') || m.id)}</div>
            <div><strong>Input:</strong> ${escapeHtml(m.inputSize || '320x320 ONNX')}</div>
          </div>
        </article>
      `;
    }).join('');

    panel.innerHTML = `
      <h2>System Dashboard</h2>
      <p style="color:#52645d;">Three-model object detection platform (phone, mouse, charger) powered by ONNX Runtime Web, Vercel, and Supabase.</p>
      <div class="cv-kpi-grid">
        <div class="cv-kpi-card"><div class="cv-kpi-label">Active Models</div><div class="cv-kpi-value">${modelsList.length}</div></div>
        <div class="cv-kpi-card"><div class="cv-kpi-label">Total Saved Detections</div><div class="cv-kpi-value">${detections.length}</div></div>
        <div class="cv-kpi-card"><div class="cv-kpi-label">Feedback Reports</div><div class="cv-kpi-value">${feedback.length}</div></div>
        <div class="cv-kpi-card"><div class="cv-kpi-label">Signed-in Role</div><div class="cv-kpi-value">${isAuth ? 'User' : 'Guest'}</div></div>
      </div>
      <div class="cv-model-grid">${cards}</div>
    `;
  } else if (tab === 'analytics') {
    if (!isAuth) {
      const localItems = readGuestList(GUEST_HISTORY_KEY);
      const totalObjects = localItems.reduce((s, i) => s + getDetectionCount(i), 0);
      panel.innerHTML = `<h2>Detection Analytics (Guest Local)</h2><p>Runs: <b>${localItems.length}</b> | Objects: <b>${totalObjects}</b></p>`;
      return;
    }
    const stats = await apiClient.getAnalytics();
    const scopeLabel = stats.scope === 'all' ? 'All users (Admin)' : 'Your saved runs';
    const rows = (stats.by_model || [])
      .map((m) => `<tr><th scope="row">${escapeHtml(m.model_name)}</th><td data-label="Runs">${m.runs}</td><td data-label="Objects">${m.objects}</td><td data-label="Avg Latency">${m.avg_inference_ms} ms</td></tr>`)
      .join('');
    panel.innerHTML = `
      <h2>Detection Analytics</h2>
      <p class="cv-muted">Scope: <strong>${escapeHtml(scopeLabel)}</strong></p>
      <p>Runs: <b>${stats.total_runs}</b> | Objects: <b>${stats.total_objects}</b> | Avg Latency: <b>${stats.avg_inference_ms} ms</b> | No-Object Rate: <b>${stats.no_object_rate}%</b></p>
      <div tabindex="0" role="region" aria-labelledby="cv-analytics-caption" class="cv-table-wrap">
        <table class="cv-data-table">
          <caption id="cv-analytics-caption">Per-Model Detection Breakdown</caption>
          <thead><tr><th>Model</th><th>Runs</th><th>Objects</th><th>Avg Latency</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4">No runs yet</td></tr>'}</tbody>
        </table>
      </div>
    `;
  } else if (tab === 'history') {
    const items = isAuth ? await apiClient.listDetections({ limit: 200 }) : readGuestList(GUEST_HISTORY_KEY);
    const fb = isAuth ? await apiClient.listFeedback() : readGuestList(GUEST_FEEDBACK_KEY);
    const models = [...new Set((items || []).map((i) => i.model_name).filter(Boolean))];
    const detectionMap = new Map((items || []).map((i) => [String(i.id), i]));
    const state = { query: '', model: 'all', onlyNoObject: false, fromDate: '', toDate: '' };

    const feedbackRows = (fb || []).map((entry) => {
      const detId = entry.detection_id ? String(entry.detection_id) : '';
      const linked = detId ? detectionMap.get(detId) : null;
      const issue = entry.feedback_type || entry.issue_type || 'wrong_label';
      const detailText = [entry.expected_label ? `Expected: ${entry.expected_label}` : '', entry.notes || entry.details || '']
        .filter(Boolean)
        .join(' — ') || '—';
      const linkedSummary = linked
        ? `${linked.model_name || 'all'} · ${linked.source_name || linked.image_name || 'upload'} · ${getDetectionCount(linked)} obj (${linked.summary_labels || 'None'})`
        : (detId ? 'Record outside current 200-run window' : 'Unlinked');
      const inspectBtn = detId
        ? `<button type="button" class="cv-link-btn" data-inspect-detection="${escapeHtml(detId)}">Inspect record</button>`
        : '—';
      return `
        <tr>
          <th scope="row">${escapeHtml(entry.created_at || '')}</th>
          <td data-label="Issue">${escapeHtml(issue)}</td>
          <td data-label="Details">${escapeHtml(detailText)}</td>
          <td data-label="Detection ID"><code>${escapeHtml(detId || 'None')}</code></td>
          <td data-label="Linked Detection">${escapeHtml(linkedSummary)}</td>
          <td data-label="Action">${inspectBtn}</td>
        </tr>
      `;
    }).join('');

    panel.innerHTML = `
      <h2>Detection History</h2>
      <div class="cv-hist-controls">
        <input id="hist-search" type="search" placeholder="Search label, model, source, or ID..." />
        <select id="hist-model">
          <option value="all">All models</option>
          ${models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
        </select>
        <input id="hist-from" type="date" aria-label="From date" />
        <input id="hist-to" type="date" aria-label="To date" />
        <label style="display:flex;gap:4px;align-items:center;font-size:14px;">
          <input id="hist-no-obj" type="checkbox" /> No-object only
        </label>
        <button id="hist-export-json" type="button" class="cv-pill">Download JSON</button>
        <button id="hist-export-csv" type="button" class="cv-pill">Download CSV</button>
        <button id="hist-report" type="button" class="cv-pill is-active">Generate Report</button>
      </div>
      <p id="hist-summary">Saved runs: <b>${items.length}</b> | Feedback entries: <b>${fb.length}</b></p>
      <pre id="hist-json" style="background:#f4f4f5;padding:12px;overflow:auto;max-height:420px;border-radius:8px;border:1px solid #d5ddd8;"></pre>
      <section id="hist-feedback-section" aria-label="Saved Feedback Reports">
        <h3 class="cv-section-title">Saved Incorrect-Detection Feedback (${fb.length})</h3>
        <div tabindex="0" role="region" aria-labelledby="cv-feedback-caption" class="cv-table-wrap">
          <table class="cv-data-table">
            <caption id="cv-feedback-caption">Feedback Linked to Saved Detection Records</caption>
            <thead><tr><th>Timestamp</th><th>Issue Type</th><th>Notes</th><th>Detection ID</th><th>Linked Detection</th><th>Inspect</th></tr></thead>
            <tbody>${feedbackRows || '<tr><td colspan="6">No feedback reports submitted yet.</td></tr>'}</tbody>
          </table>
        </div>
      </section>
    `;

    const redraw = () => {
      const filtered = filterHistoryItems(items, state);
      document.getElementById('hist-summary').innerHTML =
        `Showing <b>${filtered.length}</b> of <b>${items.length}</b> runs | Feedback entries: <b>${fb.length}</b>`;
      document.getElementById('hist-json').textContent = JSON.stringify(filtered, null, 2);
      return filtered;
    };

    document.getElementById('hist-search').addEventListener('input', (e) => { state.query = e.target.value; redraw(); });
    document.getElementById('hist-model').addEventListener('change', (e) => { state.model = e.target.value; redraw(); });
    document.getElementById('hist-from').addEventListener('change', (e) => { state.fromDate = e.target.value; redraw(); });
    document.getElementById('hist-to').addEventListener('change', (e) => { state.toDate = e.target.value; redraw(); });
    document.getElementById('hist-no-obj').addEventListener('change', (e) => { state.onlyNoObject = e.target.checked; redraw(); });
    document.getElementById('hist-export-json').addEventListener('click', () => triggerDownload(`detections-${Date.now()}.json`, JSON.stringify(redraw(), null, 2), 'application/json'));
    document.getElementById('hist-export-csv').addEventListener('click', () => triggerDownload(`detections-${Date.now()}.csv`, detectionsToCsv(redraw()), 'text/csv;charset=utf-8'));
    document.getElementById('hist-report').addEventListener('click', () => {
      const w = window.open('', '_blank');
      if (w) { w.document.open(); w.document.write(buildReportHtml(redraw(), fb, state)); w.document.close(); }
    });
    panel.querySelectorAll('[data-inspect-detection]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const detId = btn.dataset.inspectDetection || '';
        state.query = detId;
        state.model = 'all';
        state.onlyNoObject = false;
        state.fromDate = '';
        state.toDate = '';
        document.getElementById('hist-search').value = detId;
        document.getElementById('hist-model').value = 'all';
        document.getElementById('hist-no-obj').checked = false;
        document.getElementById('hist-from').value = '';
        document.getElementById('hist-to').value = '';
        redraw();
        document.getElementById('hist-json')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    redraw();
  } else if (tab === 'models') {
    const data = await fetchModelsSafe();
    const perfRows = data.map((m) => {
      const meta = MODEL_EVALUATION_META[m.id];
      if (!meta) {
        return `<tr><th scope="row">${escapeHtml(m.title || m.id)}</th><td data-label="Precision">—</td><td data-label="Recall">—</td><td data-label="F1">—</td><td data-label="mAP@0.50">—</td><td data-label="mAP@0.50–0.95">—</td><td data-label="Validation Split">—</td></tr>`;
      }
      return `
        <tr>
          <th scope="row">${escapeHtml(`${meta.code} ${meta.runName}`)}</th>
          <td data-label="Precision">${meta.precision}</td>
          <td data-label="Recall">${meta.recall}</td>
          <td data-label="F1">${meta.f1}</td>
          <td data-label="mAP@0.50">${meta.map50}</td>
          <td data-label="mAP@0.50–0.95">${meta.map50_95}</td>
          <td data-label="Validation Split">${escapeHtml(meta.valImages)}</td>
        </tr>
      `;
    }).join('');

    const infoCards = data.map((m) => {
      const meta = MODEL_EVALUATION_META[m.id];
      const labels = Array.isArray(m.labels) ? m.labels : (Array.isArray(m.classes) ? m.classes : [m.id]);
      return `
        <article class="cv-model-card">
          <h3>${escapeHtml(meta ? `${meta.code} — ${m.title || m.id} (${meta.runName})` : (m.title || m.id))}</h3>
          <div class="cv-model-meta">
            <div><strong>Supported Class:</strong> ${escapeHtml(labels.join(', '))} (ONNX class ID 0)</div>
            <div><strong>Weights File:</strong> <code>${escapeHtml(m.file || `/models/${m.id}.onnx`)}</code></div>
            <div><strong>Architecture:</strong> ${escapeHtml(meta?.architecture || `${m.size || 320}x${m.size || 320} ONNX`)}</div>
            ${meta ? `<div><strong>Dataset:</strong> ${escapeHtml(meta.dataset)}</div>` : ''}
            ${meta ? `<div><strong>Splits:</strong> ${escapeHtml(meta.splits)}</div>` : ''}
            ${meta ? `<div><strong>Limitations:</strong> ${escapeHtml(meta.limitations)}</div>` : ''}
          </div>
        </article>
      `;
    }).join('');

    panel.innerHTML = `
      <h2>Model Performance &amp; Information</h2>
      <div class="cv-note-banner">
        <strong>Validation Results Notice:</strong> Metrics below are <strong>15-epoch validation-set results</strong> from each training run's <code>results.csv</code> (batch 8, imgsz 320, AdamW, freeze=10, seed=17), <em>not</em> held-out test-set scores. Validation split sizes differ across models (M1: 35 images, M2: 300 images, M3: 10 images).
      </div>
      <div tabindex="0" role="region" aria-labelledby="cv-perf-caption" class="cv-table-wrap">
        <table class="cv-data-table">
          <caption id="cv-perf-caption">15-Epoch Validation Metrics (Epoch 15 results.csv)</caption>
          <thead>
            <tr>
              <th>Model</th>
              <th>Precision</th>
              <th>Recall</th>
              <th>F1</th>
              <th>mAP@0.50</th>
              <th>mAP@0.50–0.95</th>
              <th>Validation Split</th>
            </tr>
          </thead>
          <tbody>${perfRows}</tbody>
        </table>
      </div>
      <h3 class="cv-section-title">Active Detector Information</h3>
      <p class="cv-muted">Only the three required detectors (<code>phone</code>, <code>mouse</code>, <code>charger</code>) are active. <code>public/models/indoor.onnx</code> is retained strictly as an excluded reference asset.</p>
      <div class="cv-model-grid">${infoCards}</div>
      <details class="cv-details">
        <summary>Raw <code>/api/models</code> metadata</summary>
        <pre style="background:#f4f4f5;padding:12px;overflow:auto;border-radius:8px;border:1px solid #d5ddd8;">${escapeHtml(JSON.stringify(data, null, 2))}</pre>
      </details>
    `;
  } else if (tab === 'users') {
    if (!isAuth) { panel.innerHTML = '<h2>User Management</h2><p>Sign in with a full account to view users.</p>'; return; }
    const users = await apiClient.listUsers();
    panel.innerHTML = `<h2>User Management</h2><pre style="background:#f4f4f5;padding:12px;overflow:auto;">${escapeHtml(JSON.stringify(users, null, 2))}</pre>`;
  }
}

async function initAuth() {
  const supabase = await apiClient.supabase();
  const gateMsg = document.getElementById('cv-gate-msg');

  const sync = async () => {
    const { data } = await supabase.auth.getSession();
    const user = data?.session?.user || null;
    if (user) {
      clearGuestSession();
      currentUser = user;
      currentSessionMode = 'authenticated';
    } else if (readGuestSession()) {
      currentUser = null;
      currentSessionMode = 'guest';
    } else {
      currentUser = null;
      currentSessionMode = 'signed_out';
    }
    applyAuthGate();
  };

  document.getElementById('ui-signin').onclick = async () => {
    const email = document.getElementById('ui-email').value.trim();
    const password = document.getElementById('ui-password').value;
    if (gateMsg) gateMsg.textContent = '';
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error && gateMsg) gateMsg.textContent = error.message;
    await sync();
  };

  document.getElementById('ui-signup').onclick = async () => {
    const email = document.getElementById('ui-email').value.trim();
    const password = document.getElementById('ui-password').value;
    if (gateMsg) gateMsg.textContent = '';
    const { error } = await supabase.auth.signUp({ email, password });
    if (gateMsg) gateMsg.textContent = error ? error.message : 'Sign-up sent. Check your email to confirm.';
  };

  document.getElementById('ui-guest').onclick = async () => {
    writeGuestSession();
    await sync();
  };

  document.getElementById('ui-signout').onclick = async () => {
    window.AppCamera?.stop?.();
    clearGuestSession();
    if (currentSessionMode === 'authenticated') await supabase.auth.signOut();
    await sync();
  };

  supabase.auth.onAuthStateChange(sync);
  await sync();
}

ensureShell();
applyAuthGate();

document.querySelectorAll('#cv-nav-tabs [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

initAuth().catch((err) => {
  const gateMsg = document.getElementById('cv-gate-msg');
  if (gateMsg) gateMsg.textContent = `Auth error: ${err.message}`;
});

window.AppPersistence = {
  isAuthenticated() {
    return currentSessionMode === 'authenticated' || currentSessionMode === 'guest';
  },
  isGuest() {
    return currentSessionMode === 'guest';
  },
  async saveRun(run) {
    const entry = { ...run, id: `local-${Date.now()}`, created_at: new Date().toISOString() };
    if (currentSessionMode === 'guest') {
      appendGuestList(GUEST_HISTORY_KEY, entry);
      return entry;
    }
    if (!currentUser) return null;
    return apiClient.saveDetection({ ...run, user_id: currentUser.id });
  },
  async sendFeedback(fb) {
    const entry = { ...fb, id: `fb-${Date.now()}`, created_at: new Date().toISOString() };
    if (currentSessionMode === 'guest') {
      appendGuestList(GUEST_FEEDBACK_KEY, entry);
      return entry;
    }
    if (!currentUser) return null;
    return apiClient.submitFeedback({ ...fb, user_id: currentUser.id });
  }
};
