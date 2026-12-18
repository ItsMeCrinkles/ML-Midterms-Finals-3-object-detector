// api/feedback.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

function getBearerToken(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

module.exports = async function handler(req, res) {
  try {
    const supabase = getSupabaseAdmin();
    const token = getBearerToken(req);

    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Guest feedback stays local in the browser.'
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
      const { detection_id, limit = '50' } = req.query || {};
      const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

      let query = supabase
        .from('feedback')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit);

      if (!isAdmin) {
        query = query.eq('user_id', user.id);
      }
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
      let body;
      try {
        body = typeof req.body === 'string'
          ? (req.body.trim() ? JSON.parse(req.body) : {})
          : (req.body && typeof req.body === 'object' ? req.body : {});
      } catch {
        return res.status(400).json({ error: 'Invalid JSON request body' });
      }

      const {
        detection_id = null,
        feedback_type = body.issue_type || 'wrong_label',
        expected_label = '',
        notes = body.details || ''
      } = body;

      const cleanDetectionId = typeof detection_id === 'string'
        ? (detection_id.trim() || null)
        : (detection_id ?? null);
      const cleanType = String(feedback_type || '').trim();
      const cleanExpected = String(expected_label || '').trim();
      const cleanNotes = String(notes || '').trim();

      if (!cleanType && !cleanNotes && !cleanExpected) {
        return res.status(400).json({ error: 'Provide feedback details' });
      }

      if (cleanDetectionId !== null) {
        const { data: detRow, error: detErr } = await supabase
          .from('detections')
          .select('id, user_id')
          .eq('id', cleanDetectionId)
          .maybeSingle();

        if (detErr) {
          return res.status(400).json({ error: 'Invalid detection_id.' });
        }
        if (!detRow) {
          return res.status(404).json({ error: 'Linked detection record not found.' });
        }
        if (!isAdmin && detRow.user_id !== user.id) {
          return res.status(403).json({ error: 'Cannot attach feedback to another user\'s detection.' });
        }
      }

      const { data, error } = await supabase
        .from('feedback')
        .insert([{
          detection_id: cleanDetectionId,
          user_id: user.id,
          feedback_type: cleanType || 'wrong_label',
          expected_label: cleanExpected,
          notes: cleanNotes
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
