// public/ui-bridge.js
import { apiClient } from './apiClient.js';

let currentUser = null;

function ensureShell() {
  if (document.getElementById('app-shell-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'app-shell-bar';
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;background:#163828;color:#fff;font-family:system-ui,sans-serif;';
  bar.innerHTML = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      <button type="button" data-tab="detector">Detector</button>
      <button type="button" data-tab="dashboard">Dashboard</button>
      <button type="button" data-tab="history">History</button>
      <button type="button" data-tab="analytics">Analytics</button>
      <button type="button" data-tab="models">Models</button>
      <button type="button" data-tab="users">Users</button>
    </div>
    <div style="margin-left:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
      <span id="ui-auth-status">Checking auth...</span>
      <input id="ui-email" type="email" placeholder="Email" style="padding:4px 8px;" />
      <input id="ui-password" type="password" placeholder="Password" style="padding:4px 8px;" />
      <button id="ui-signin" type="button">Sign In</button>
      <button id="ui-signup" type="button">Sign Up</button>
      <button id="ui-signout" type="button" hidden>Sign Out</button>
    </div>
  `;

  const panel = document.createElement('main');
  panel.id = 'ui-view-panel';
  panel.style.cssText = 'max-width:1100px;margin:16px auto;padding:0 16px;font-family:system-ui,sans-serif;';
  panel.hidden = true;

  document.body.prepend(bar);
  bar.insertAdjacentElement('afterend', panel);

  // Wrap existing page children as the Detector view
  const detectorWrap = document.createElement('div');
  detectorWrap.id = 'detector-view-wrap';
  Array.from(document.body.children).forEach((el) => {
    if (el !== bar && el !== panel) detectorWrap.appendChild(el);
  });
  bar.insertAdjacentElement('afterend', detectorWrap);
}

function setActiveTab(tab) {
  const detectorWrap = document.getElementById('detector-view-wrap');
  const panel = document.getElementById('ui-view-panel');
  if (tab === 'detector') {
    detectorWrap.hidden = false;
    panel.hidden = true;
    return;
  }
  detectorWrap.hidden = true;
  panel.hidden = false;
  renderTab(tab).catch((err) => {
    panel.innerHTML = `<p style="color:#b91c1c;">Error: ${err.message}</p>`;
  });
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
  const statusEl = document.getElementById('ui-auth-status');
  const signOutBtn = document.getElementById('ui-signout');

  const sync = async () => {
    const { data } = await supabase.auth.getSession();
    currentUser = data?.session?.user || null;
    statusEl.textContent = currentUser ? `Signed in: ${currentUser.email}` : 'Signed out';
    signOutBtn.hidden = !currentUser;
  };

  document.getElementById('ui-signin').onclick = async () => {
    const email = document.getElementById('ui-email').value.trim();
    const password = document.getElementById('ui-password').value;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert(error.message);
    await sync();
  };

  document.getElementById('ui-signup').onclick = async () => {
    const email = document.getElementById('ui-email').value.trim();
    const password = document.getElementById('ui-password').value;
    const { error } = await supabase.auth.signUp({ email, password });
    alert(error ? error.message : 'Sign-up sent. Check your email to confirm.');
  };

  signOutBtn.onclick = async () => {
    await supabase.auth.signOut();
    await sync();
  };

  supabase.auth.onAuthStateChange(sync);
  await sync();
}

ensureShell();
document.querySelectorAll('#app-shell-bar [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});
initAuth().catch((err) => {
  const el = document.getElementById('ui-auth-status');
  if (el) el.textContent = `Auth error: ${err.message}`;
});

// Expose helper for your detector script to persist runs & feedback
window.AppPersistence = {
  async saveRun(run) {
    return apiClient.saveDetection({ ...run, user_id: currentUser?.id || null });
  },
  async sendFeedback(fb) {
    return apiClient.submitFeedback({ ...fb, user_id: currentUser?.id || null });
  }
};