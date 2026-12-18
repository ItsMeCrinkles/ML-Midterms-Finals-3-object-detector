// public/apiClient.js
let cachedConfig = null;
let cachedSupabase = null;

function normalizeSupabaseUrl(rawUrl = '') {
  return String(rawUrl).replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

export async function getConfig() {
  if (cachedConfig) return cachedConfig;
  const res = await fetch('/api/config', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load config');
  cachedConfig = {
    ...data,
    baseUrl: normalizeSupabaseUrl(data.url)
  };
  return cachedConfig;
}

export async function getSupabaseBrowserClient() {
  if (cachedSupabase) return cachedSupabase;
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  const cfg = await getConfig();
  cachedSupabase = createClient(cfg.baseUrl, cfg.publishableKey);
  return cachedSupabase;
}

async function authHeaders({ includeJson = true } = {}) {
  const headers = includeJson ? { 'Content-Type': 'application/json' } : {};
  try {
    const supabase = await getSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Allow unauthenticated requests where backend permits
  }
  return headers;
}

export const apiClient = {
  config: getConfig,
  supabase: getSupabaseBrowserClient,

  async listDetections({ model = 'all', label = 'all', q = '', limit = 50 } = {}) {
    const params = new URLSearchParams({ model, label, q, limit: String(limit) });
    const res = await fetch(`/api/detections?${params.toString()}`, {
      headers: await authHeaders({ includeJson: false })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load detections');
    return data.detections || [];
  },

  async saveDetection(payload) {
    const res = await fetch('/api/detections', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to save detection');
    return data.detection;
  },

  async listFeedback(detectionId = '') {
    const qs = detectionId ? `?detection_id=${encodeURIComponent(detectionId)}` : '';
    const res = await fetch(`/api/feedback${qs}`, {
      headers: await authHeaders({ includeJson: false })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load feedback');
    return data.feedback || [];
  },

  async submitFeedback(payload) {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit feedback');
    return data.feedback;
  },

  async getAnalytics() {
    const res = await fetch('/api/analytics', {
      cache: 'no-store',
      headers: await authHeaders({ includeJson: false })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load analytics');
    return data;
  },

  async listUsers() {
    const res = await fetch('/api/users', { headers: await authHeaders({ includeJson: false }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load users');
    return data.users || [];
  },

  async updateUser({ id, role, is_active }) {
    const res = await fetch('/api/users', {
      method: 'PATCH',
      headers: await authHeaders(),
      body: JSON.stringify({ id, role, is_active })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update user');
    return data.user;
  }
};
