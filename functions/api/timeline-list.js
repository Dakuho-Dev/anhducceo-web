// GET /api/timeline-list — trả về 21 chủ đề timeline (cần đăng nhập)
import { json, unauthorized } from '../_lib.js';
import { requireTlAuth } from '../_tl.js';

export async function onRequestGet({ request, env }) {
  if (!(await requireTlAuth(request, env))) return unauthorized();

  const { results } = await env.KH_DB.prepare(
    `SELECT id, ten, load_date, peak_date, sell_end, shops, erank, tactic, img, erank_kw, target_listings, shop_targets, thu_tu, updated_at
     FROM timeline
     ORDER BY thu_tu ASC, id ASC`
  ).all();

  return json({ success: true, themes: results || [] });
}
