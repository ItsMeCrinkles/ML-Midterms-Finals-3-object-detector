// public/ui-bridge.js
import { apiClient } from './apiClient.js';

let currentUser = null;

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
      transition: background 0.15s ease, transform 0.1s ease;
    }
    .cv-pill:hover:not(:disabled) {
      background: #ffffff;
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
      transition: filter 0.2s ease, transform 0.2s ease;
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
      width: min(100%, 400px);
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
    .cv-auth-card h2 {
      margin: 0;
      font-size: 1.35rem;
      color: #10392f;
    }
    .cv-auth-card p {
      margin: 0;
      font-size: 0.88rem;
      color: #52645d;
    }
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
    .cv-btn-primary,
    .cv-btn-secondary {
      padding: 10px 14px;
      border-radius: 8px;
      font: 600 0.9rem/1.1 system-ui, -apple-system, sans-serif;
      cursor: pointer;
      border: 1px solid #10392f;
    }
    .cv-btn-primary {
      background: #10392f;
      color: #ffffff;
    }
    .cv-btn-primary:hover {
      background: #195244;
    }
    .cv-btn-secondary {
      background: #ffffff;
      color: #10392f;
    }
    .cv-btn-secondary:hover {
      background: #eef5f1;
    }
    #cv-gate-msg {
      min-height: 1.2em;
      font-size: 0.84rem;
      color: #b91c1c;
    }
    @media (max-width: 920px) {
      #app-shell-bar {
        grid-template-columns: 1fr auto;
      }
      .cv-tabs {
        grid-column: 1 / -1;
        order: 3;
        justify-content: flex-start;
        overflow-x: auto;
      }
    }
  `;
  document.head.appendChild(style);
}

function ensureShell() {
  injectStyles();
  if (document.getElementById('app-shell-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'app-shell-bar';
  bar.innerHTML = `
    <div class="cv-bar-left">
      <span aria-hidden="true">▣</span>
      <span>CV Lab</span>
    </div>
    <div class="cv-tabs" id="cv-nav-tabs" hidden>
      <button type="button" class="cv-pill is-active" data-tab="detector">Detector</button>
      <button type="button" class="cv-pill" data-tab="dashboard">Dashboard</button>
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
      <p>Log in with your account to unlock the detector, tabs, history, and analytics.</p>
      <input id="ui-email" type="email" autocomplete="email" placeholder="Email" />
      <input id="ui-password" type="password" autocomplete="current-password" placeholder="Password" />
      <div class="cv-auth-actions">
        <button id="ui-signin" class="cv-btn-primary" type="button">Sign In</button>
        <button id="ui-signup" class="cv-btn-secondary" type="button">Sign Up</button>
      </div>
      <div id="cv-gate-msg" role="status" aria-live="polite"></div>
    </div>
  `;

  document.body.prepend(bar);

  const existingChildren = Array.from(document.body.children).filter(
    (el) => el !== bar && el !== gate
  );
  for (const el of existingChildren) {
    workspaceWrap.appendChild(el);
  }
  workspaceWrap.appendChild(panel);

  bar.insertAdjacentElement('afterend', workspaceWrap);
  workspaceWrap.insertAdjacentElement('afterend', gate);
}

function setActiveTab(tab) {
  if (!currentUser) return;

  const navButtons = document.querySelectorAll('#cv-nav-tabs [data-tab]');
  navButtons.forEach((btn) => {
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
    panel.innerHTML = `<p style="color:#b91c1c;">Error: ${err.message}</p>`;
  });
}

function applyAuthGate(user) {
  const signedIn = Boolean(user);
  const tabs = document.getElementById('cv-nav-tabs');
  const sessionControls = document.getElementById('cv-session-controls');
  const gate = document.getElementById('cv-auth-gate');
  const workspaceWrap = document.getElementById('cv-workspace-wrap');
  const statusEl = document.getElementById('ui-auth-status');
  const signOutBtn = document.getElementById('ui-signout');
  const gateMsg = document.getElementById('cv-gate-msg');

  if (tabs) tabs.hidden = !signedIn;
  if (sessionControls) sessionControls.hidden = !signedIn;
  if (gate) gate.hidden = signedIn;
  if (workspaceWrap) workspaceWrap.classList.toggle('is-auth-locked', !signedIn);

  if (statusEl) {
    statusEl.textContent = signedIn ? `Signed in: ${user.email}` : 'Signed out';
  }
  if (signOutBtn) signOutBtn.hidden = !signedIn;
  if (gateMsg && signedIn) gateMsg.textContent = '';

  document.querySelectorAll('#cv-nav-tabs .cv-pill').forEach((btn) => {
    btn.disabled = !signedIn;
  });
  for (const id of ['detector', 'photo', 'confidence', 'detect']) {
    const el = document.getElementById(id);
    if (el) el.disabled = !signedIn;
  }
  document.querySelectorAll('#samples button').forEach((btn) => {
    btn.disabled = !signedIn;
  });

  if (signedIn) {
    setActiveTab('detector');
  } else {
    const detectorMain = document.querySelector('#cv-workspace-wrap > main:not(#ui-view-panel)');
    const panel = document.getElementById('ui-view-panel');
    if (detectorMain) detectorMain.hidden = false;
    if (panel) {
      panel.hidden = true;
      panel.innerHTML = '';
    }
  }
}

async function renderTab(tab) {
  const panel = document.getElementById('ui-view-panel');
  if (tab === 'dashboard' || tab === 'analytics') {
    const stats = await apiClient.getAnalytics();
    const rows = (stats.by_model || [])
      .map((m) => `<tr><td>${m.model_name}</td><td>${m.runs}</td><td>${m.objects}</td><td>${m.avg_inference_ms} ms</td></tr>`)
      .join('');
    panel.innerHTML = `
      <h2>${tab === 'dashboard' ? 'Dashboard' : 'Detection Analytics'}</h2>
      <p>Runs: <b>${stats.total_runs}</b> | Objects: <b>${stats.total_objects}</b> | Avg Latency: <b>${stats.avg_inference_ms} ms</b> | No-Object Rate: <b>${stats.no_object_rate}%</b></p>
      <table border="1" cellpadding="6" cellspacing="0">
        <thead><tr><th>Model</th><th>Runs</th><th>Objects</th><th>Avg Latency</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="4">No runs yet</td></tr>'}</tbody>
      </table>
    `;
  } else if (tab === 'history') {
    const items = await apiClient.listDetections({ limit: 50 });
    const fb = await apiClient.listFeedback();
    panel.innerHTML = `
      <h2>Detection History</h2>
      <p>Saved runs: <b>${items.length}</b> | Feedback entries: <b>${fb.length}</b></p>
      <pre style="background:#f4f4f5;padding:12px;overflow:auto;">${JSON.stringify(items, null, 2)}</pre>
    `;
  } else if (tab === 'models') {
    const res = await fetch('/api/models');
    const data = await res.json();
    panel.innerHTML = `
      <h2>Model Information</h2>
      <pre style="background:#f4f4f5;padding:12px;overflow:auto;">${JSON.stringify(data, null, 2)}</pre>
    `;
  } else if (tab === 'users') {
    if (!currentUser) {
      panel.innerHTML = '<h2>User Management</h2><p>Sign in first to load user profiles.</p>';
      return;
    }
    const users = await apiClient.listUsers();
    panel.innerHTML = `
      <h2>User Management</h2>
      <pre style="background:#f4f4f5;padding:12px;overflow:auto;">${JSON.stringify(users, null, 2)}</pre>
    `;
  }
}

async function initAuth() {
  const supabase = await apiClient.supabase();
  const signOutBtn = document.getElementById('ui-signout');
  const gateMsg = document.getElementById('cv-gate-msg');

  const sync = async () => {
    const { data } = await supabase.auth.getSession();
    currentUser = data?.session?.user || null;
    applyAuthGate(currentUser);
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
    if (gateMsg) {
      gateMsg.textContent = error ? error.message : 'Sign-up sent. Check your email to confirm.';
    }
  };

  signOutBtn.onclick = async () => {
    await supabase.auth.signOut();
    await sync();
  };

  supabase.auth.onAuthStateChange(sync);
  await sync();
}

ensureShell();
applyAuthGate(null);

document.querySelectorAll('#cv-nav-tabs [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

initAuth().catch((err) => {
  const gateMsg = document.getElementById('cv-gate-msg');
  if (gateMsg) gateMsg.textContent = `Auth error: ${err.message}`;
});

window.AppPersistence = {
  isAuthenticated() {
    return Boolean(currentUser);
  },
  async saveRun(run) {
    if (!currentUser) return null;
    return apiClient.saveDetection({ ...run, user_id: currentUser.id });
  },
  async sendFeedback(fb) {
    if (!currentUser) return null;
    return apiClient.submitFeedback({ ...fb, user_id: currentUser.id });
  }
};
