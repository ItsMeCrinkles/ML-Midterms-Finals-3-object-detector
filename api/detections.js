// api/detections.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();

    if (req.method === 'GET') {
      const { model, label, q, limit = '50' } = req.query || {};
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

      let query = supabase
        .from('detections')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (model && model !== 'all') {
        query = query.eq('model_name', model);
      }
      if (label && label !== 'all') {
        query = query.ilike('summary_labels', `%${label}%`);
      }
      if (q && q.trim()) {
        query = query.or(`source_name.ilike.%${q.trim()}%,model_name.ilike.%${q.trim()}%`);
      }

      const { data, error } = await query;
      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ detections: data || [] });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const {
        user_id = null,
        model_name,
        source_name = 'upload',
        mode = 'single',
        confidence_threshold = 0.5,
        object_count = 0,
        inference_ms = 0,
        detections_json = [],
        summary_labels = ''
      } = body;

      if (!model_name) {
        return res.status(400).json({ error: 'model_name is required' });
      }

      const countNum = Number(object_count) || 0;
      const payload = {
        user_id,
        model_name,
        source_name,
        mode,
        confidence_threshold: Number(confidence_threshold) || 0.5,
        object_count: countNum,
        no_object_detected: countNum === 0,
        inference_ms: Number(inference_ms) || 0,
        summary_labels,
        detections_json
      };

      const { data, error } = await supabase
        .from('detections')
        .insert([payload])
        .select()
        .single();

      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.status(201).json({ detection: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};