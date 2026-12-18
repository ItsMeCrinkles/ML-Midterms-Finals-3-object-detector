// api/feedback.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();

    if (req.method === 'GET') {
      const { detection_id, limit = '50' } = req.query || {};
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

      let query = supabase
        .from('feedback')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (detection_id) {
        query = query.eq('detection_id', detection_id);
      }

      const { data, error } = await query;
      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ feedback: data || [] });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const {
        detection_id = null,
        user_id = null,
        feedback_type = 'incorrect_label',
        expected_label = '',
        notes = ''
      } = body;

      if (!feedback_type && !notes.trim() && !expected_label.trim()) {
        return res.status(400).json({ error: 'Provide feedback details' });
      }

      const { data, error } = await supabase
        .from('feedback')
        .insert([{
          detection_id,
          user_id,
          feedback_type,
          expected_label: String(expected_label || '').trim(),
          notes: String(notes || '').trim()
        }])
        .select()
        .single();

      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.status(201).json({ feedback: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
