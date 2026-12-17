// site/api/config.js
const { getPublicSupabaseConfig } = require('../lib/supabaseServer');

module.exports = function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url, publishableKey } = getPublicSupabaseConfig();
  if (!url || !publishableKey) {
    return res.status(500).json({ error: 'Supabase public config is not set' });
  }

  return res.status(200).json({ url, publishableKey });
};