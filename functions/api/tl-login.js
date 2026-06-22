// POST /api/tl-login — đăng nhập Timeline (mật khẩu riêng TL_PASSWORD)
import { json, getIp, rateLimit, timingSafeEqual, randomToken } from '../_lib.js';
import { buildTlCookie, TL_HOURS } from '../_tl.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  const ok = await rateLimit(env, ip, 'tl-login', 5, 60);
  if (!ok) return json({ success: false, error: 'Quá nhiều lần thử. Vui lòng chờ 1 phút.' }, 429);

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const password = typeof body.password === 'string' ? body.password : '';
  const expected = env.TL_PASSWORD || '';
  if (!expected) return json({ success: false, error: 'Hệ thống chưa cấu hình mật khẩu timeline (TL_PASSWORD).' }, 500);
  if (!timingSafeEqual(password, expected)) return json({ success: false, error: 'Sai mật khẩu' }, 401);

  const token = randomToken(32);
  await env.KH_DB.prepare(
    `INSERT INTO tl_session (token, expires_at) VALUES (?, datetime('now', '+${TL_HOURS} hours'))`
  ).bind(token).run();

  return json({ success: true }, 200, { 'Set-Cookie': buildTlCookie(token, TL_HOURS) });
}
