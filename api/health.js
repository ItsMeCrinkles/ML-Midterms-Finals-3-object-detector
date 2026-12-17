// site/api/health.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('detections').select('id').limit(1);

    if (error) {
      return res.status(500).json({ ok: false, error: error.message });
    }

    return res.status(200).json({ ok: true, database: 'connected' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
};