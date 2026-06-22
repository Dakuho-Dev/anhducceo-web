// POST /api/team-update — phân listing cho NGƯỜI trên 1 shop trong 1 tháng
// Body: { shop, ym, ideas:{tên:số}, designers:{tên:số} }
import { json, unauthorized, cleanText } from '../_lib.js';
import { requireTlAuth } from '../_tl.js';

const isYm = s => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
const normObj = o => {
  const r = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    for (const k of Object.keys(o)) {
      const name = cleanText(k, 40);
      const val = Math.max(0, Math.min(100000, parseInt(o[k], 10) || 0));
      if (name && val > 0) r[name] = val;
    }
  }
  return r;
};

export async function onRequestPost({ request, env }) {
  if (!(await requireTlAuth(request, env))) return unauthorized();

  let b;
  try { b = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const shop = cleanText(b.shop || '', 60);
  const ym = b.ym;
  if (!shop) return json({ success: false, error: 'Thiếu shop' }, 400);
  if (!isYm(ym)) return json({ success: false, error: 'Tháng không hợp lệ' }, 400);

  const ideas = normObj(b.ideas), designers = normObj(b.designers);
  const iJson = JSON.stringify(ideas), dJson = JSON.stringify(designers);
  const ic = Object.keys(ideas).length, dc = Object.keys(designers).length;

  await env.KH_DB.prepare(
    `INSERT INTO team_month (shop, ym, ideas, designers, idea_count, designer_count) VALUES (?,?,?,?,?,?)
     ON CONFLICT(shop, ym) DO UPDATE SET ideas=?, designers=?, idea_count=?, designer_count=?`
  ).bind(shop, ym, iJson, dJson, ic, dc, iJson, dJson, ic, dc).run();

  return json({ success: true });
}
