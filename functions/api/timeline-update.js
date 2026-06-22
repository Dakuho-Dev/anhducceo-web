// POST /api/timeline-update — sửa 1 chủ đề (cần đăng nhập)
// Body: { id, tactic?, load_date?, peak_date?, sell_end?, erank?, shops? }
import { json, unauthorized, cleanText } from '../_lib.js';
import { requireTlAuth } from '../_tl.js';

const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function onRequestPost({ request, env }) {
  if (!(await requireTlAuth(request, env))) return unauthorized();

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  if (!id) return json({ success: false, error: 'Thiếu id' }, 400);

  const fields = {};
  if (typeof body.tactic === 'string')  fields.tactic = cleanText(body.tactic, 500);
  if (typeof body.erank === 'string')   fields.erank = cleanText(body.erank, 20);
  if (typeof body.shops === 'string')   fields.shops = cleanText(body.shops, 400);
  if (isDate(body.load_date)) fields.load_date = body.load_date;
  if (isDate(body.peak_date)) fields.peak_date = body.peak_date;
  if (isDate(body.sell_end))  fields.sell_end = body.sell_end;
  const tl = parseInt(body.target_listings, 10);
  if (!isNaN(tl) && tl >= 0 && tl <= 100000) fields.target_listings = tl;
  if (body.shop_targets && typeof body.shop_targets === 'object' && !Array.isArray(body.shop_targets)) {
    const st = {};
    for (const k of Object.keys(body.shop_targets)) {
      const name = cleanText(k, 60);
      const v = parseInt(body.shop_targets[k], 10);
      if (name && !isNaN(v) && v >= 0 && v <= 100000) st[name] = v;
    }
    fields.shop_targets = JSON.stringify(st);
  }

  const keys = Object.keys(fields);
  if (!keys.length) return json({ success: false, error: 'Không có gì để cập nhật' }, 400);

  const setClause = keys.map(k => `${k} = ?`).join(', ');
  const vals = keys.map(k => fields[k]);

  await env.KH_DB.prepare(
    `UPDATE timeline SET ${setClause}, updated_at = datetime('now') WHERE id = ?`
  ).bind(...vals, id).run();

  return json({ success: true });
}
