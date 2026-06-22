// POST /api/config-set — lưu 1 cấu hình app (vd des_cap). Body: { key, value }
import { json, unauthorized, cleanText } from '../_lib.js';
import { requireTlAuth } from '../_tl.js';

const ALLOWED = ['des_cap'];

export async function onRequestPost({ request, env }) {
  if (!(await requireTlAuth(request, env))) return unauthorized();

  let b;
  try { b = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const key = cleanText(b.key || '', 40);
  if (!ALLOWED.includes(key)) return json({ success: false, error: 'Khóa không hợp lệ' }, 400);

  let value = parseInt(b.value, 10);
  if (isNaN(value) || value < 1 || value > 100000) return json({ success: false, error: 'Giá trị không hợp lệ' }, 400);

  await env.KH_DB.prepare(
    `INSERT INTO app_config (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = ?`
  ).bind(key, String(value), String(value)).run();

  return json({ success: true });
}
