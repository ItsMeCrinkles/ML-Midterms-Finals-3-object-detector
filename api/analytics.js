// api/analytics.js
const { getSupabaseAdmin } = require('../lib/supabaseServer');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('detections')
      .select('model_name, object_count, no_object_detected, inference_ms, summary_labels, created_at')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const rows = data || [];
    const totalRuns = rows.length;
    let totalObjects = 0;
    let totalLatency = 0;
    let noObjectRuns = 0;
    const byModel = {};

    for (const row of rows) {
      const count = Number(row.object_count) || 0;
      const ms = Number(row.inference_ms) || 0;
      const isEmpty = Boolean(row.no_object_detected) || count === 0;

      totalObjects += count;
      totalLatency += ms;
      if (isEmpty) noObjectRuns += 1;

      const model = row.model_name || 'unknown';
      if (!byModel[model]) {
        byModel[model] = { runs: 0, objects: 0, latencySum: 0 };
      }
      byModel[model].runs += 1;
      byModel[model].objects += count;
      byModel[model].latencySum += ms;
    }

    const modelBreakdown = Object.entries(byModel).map(([model_name, stats]) => ({
      model_name,
      runs: stats.runs,
      objects: stats.objects,
      avg_inference_ms: stats.runs ? Number((stats.latencySum / stats.runs).toFixed(2)) : 0
    }));

    return res.status(200).json({
      total_runs: totalRuns,
      total_objects: totalObjects,
      avg_inference_ms: totalRuns ? Number((totalLatency / totalRuns).toFixed(2)) : 0,
      no_object_runs: noObjectRuns,
      no_object_rate: totalRuns ? Number(((noObjectRuns / totalRuns) * 100).toFixed(1)) : 0,
      by_model: modelBreakdown
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};