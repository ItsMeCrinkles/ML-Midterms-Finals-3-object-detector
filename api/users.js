// api/users.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

async function getCallerProfile(supabase, req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { error: 'Missing bearer token', status: 401 };

  const { data: userData, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { error: 'Invalid or expired session', status: 401 };
  }

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('id, email, role, is_active, created_at')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile) {
    return { error: 'Profile not found', status: 404 };
  }

  return { caller: profile };
}

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();
    const { caller, error, status } = await getCallerProfile(supabase, req);
    if (error) {
      return res.status(status).json({ error });
    }

    if (req.method === 'GET') {
      if (caller.role !== 'admin') {
        return res.status(200).json({ users: [caller] });
      }

      const { data, error: listErr } = await supabase
        .from('profiles')
        .select('id, email, role, is_active, created_at')
        .order('created_at', { ascending: false });

      if (listErr) return res.status(500).json({ error: listErr.message });
      return res.status(200).json({ users: data || [] });
    }

    if (req.method === 'PATCH') {
      if (caller.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
      }

      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const { id, role, is_active } = body;
      if (!id) return res.status(400).json({ error: 'User id is required' });

      const updates = {};
      if (role && ['user', 'admin'].includes(role)) updates.role = role;
      if (typeof is_active === 'boolean') updates.is_active = is_active;

      const { data, error: updErr } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', id)
        .select('id, email, role, is_active, created_at')
        .single();

      if (updErr) return res.status(500).json({ error: updErr.message });
      return res.status(200).json({ user: data });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};