// GET /api/du-an/state — trả ảnh chụp lần xem gần nhất (để vẽ lại khi tải trang).
import {
  json, unauthorized, requireDuAuth, summarizeStats, formatViDate
} from '../../_lib-du.js';

export async function onRequestGet({ request, env }) {
  const token = await requireDuAuth(request, env);
  if (!token) return unauthorized();

  const row = await env.DUAN_DB.prepare(
    `SELECT rows_json, summary, fetched_at FROM snapshot WHERE id = 1`
  ).first();

  const tasks = row ? JSON.parse(row.rows_json) : [];
  const stats = summarizeStats(tasks);

  return json({
    success: true,
    has_data: !!row,
    tasks,
    stats,
    summary: row ? row.summary : '',
    fetched_at: row ? row.fetched_at : null,
    project: env.DUAN_PROJECT || 'Dự án',
    deadline: env.DUAN_DEADLINE || '',
    deadline_vi: formatViDate(env.DUAN_DEADLINE)
  });
}
