// api/detections.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

function getBearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function escapeIlike(value) {
  return String(value || '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function sanitizeOrSearch(value) {
  const stripped = String(value || '').trim().replace(/[,()"']/g, ' ').replace(/\s+/g, ' ').trim();
  return escapeIlike(stripped);
}

function parseBody(raw) {
  if (typeof raw !== 'string') return raw && typeof raw === 'object' ? raw : {};
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();
    const token = getBearerToken(req);

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Guest sessions stay local in the browser.'
      });
    }

    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }

    const user = authData.user;
    const { data: profile, error: profError } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .maybeSingle();

    if (profError) {
      return res.status(500).json({ error: profError.message });
    }

    const isAdmin = profile?.role === 'admin' && profile?.is_active !== false;

    if (req.method === 'GET') {
      const { model, label, q, limit = '50' } = req.query || {};
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

      let query = supabase
        .from('detections')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (!isAdmin) {
        query = query.eq('user_id', user.id);
      }
      if (model && model !== 'all') {
        query = query.eq('model_name', model);
      }
      if (label && label !== 'all') {
        query = query.ilike('summary_labels', `%${escapeIlike(label)}%`);
      }
      const safeSearch = sanitizeOrSearch(q);
      if (safeSearch) {
        query = query.or(`source_name.ilike.%${safeSearch}%,model_name.ilike.%${safeSearch}%`);
      }

      const { data, error } = await query;
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ detections: data || [] });
    }

    if (req.method === 'POST') {
      let body;
      try {
        body = parseBody(req.body);
      } catch {
        return res.status(400).json({ error: 'Invalid JSON request body' });
      }

      const {
        model_name,
        source_name = 'upload',
        mode = 'single',
        confidence_threshold = 0.5,
        object_count,
        objects_count,
        inference_ms = 0,
        detections_json,
        detections,
        summary_labels = ''
      } = body;

      if (!model_name) {
        return res.status(400).json({ error: 'model_name is required' });
      }

      const boxes = Array.isArray(detections_json)
        ? detections_json
        : (Array.isArray(detections) ? detections : []);
      const rawCount = object_count ?? objects_count;
      const countNum = rawCount !== undefined && rawCount !== null && Number.isFinite(Number(rawCount))
        ? Math.max(0, Math.round(Number(rawCount)))
        : boxes.length;
      const thresholdNum = Number(confidence_threshold);
      const inferenceNum = Number(inference_ms);

      const payload = {
        user_id: user.id,
        model_name: String(model_name),
        source_name: String(source_name || 'upload'),
        mode: String(mode || 'single'),
        confidence_threshold: Number.isFinite(thresholdNum) ? thresholdNum : 0.5,
        object_count: countNum,
        no_object_detected: countNum === 0,
        inference_ms: Number.isFinite(inferenceNum) && inferenceNum >= 0 ? inferenceNum : 0,
        summary_labels: String(summary_labels || ''),
        detections_json: boxes
      };

      const { data, error } = await supabase
        .from('detections')
        .insert([payload])
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      return res.status(201).json({ detection: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
