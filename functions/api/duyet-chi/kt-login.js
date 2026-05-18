// POST /api/duyet-chi/kt-login — kế toán đăng nhập bằng password
// Body: { password: "..." }
// Trả cookie session 24h. Rate limit 5 lần/phút/IP.

import { json, getIp, rateLimit, timingSafeEqual, randomToken, buildSessionCookie, SESSION_HOURS } from '../../_lib-dc.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  const ok = await rateLimit(env, ip, 'kt-login', 5, 60);
  if (!ok) return json({ success: false, error: 'Quá nhiều lần đăng nhập. Thử lại sau 1 phút.' }, 429);

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!password || password.length > 200) return json({ success: false, error: 'Mật khẩu không hợp lệ' }, 400);

  if (!env.KT_PASSWORD) return json({ success: false, error: 'Hệ thống chưa cấu hình' }, 500);

  if (!timingSafeEqual(password, env.KT_PASSWORD)) {
    return json({ success: false, error: 'Sai mật khẩu' }, 401);
  }

  // Tạo session
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  await env.DC_DB.prepare(`INSERT INTO session_kt (token, expires_at) VALUES (?, ?)`).bind(token, expiresAt).run();

  return json({ success: true }, 200, { 'Set-Cookie': buildSessionCookie(token) });
}
