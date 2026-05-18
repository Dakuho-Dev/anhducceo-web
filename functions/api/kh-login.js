// POST /api/kh-login
// Đăng nhập sổ khách hàng. So sánh password với env.ADMIN_PASSWORD (wrangler secret).

import {
  json, getIp, rateLimit, timingSafeEqual, randomToken,
  buildSessionCookie, SESSION_HOURS
} from '../_lib.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);

  // Rate limit: max 5 lần / phút / IP — chống brute force
  const ok = await rateLimit(env, ip, 'kh-login', 5, 60);
  if (!ok) {
    return json({ success: false, error: 'Quá nhiều lần thử. Vui lòng chờ 1 phút.' }, 429);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const password = typeof body.password === 'string' ? body.password : '';
  const expected = env.ADMIN_PASSWORD || '';

  if (!expected) {
    return json({ success: false, error: 'Hệ thống chưa cấu hình mật khẩu. Liên hệ admin.' }, 500);
  }

  if (!timingSafeEqual(password, expected)) {
    return json({ success: false, error: 'Sai mật khẩu' }, 401);
  }

  // Tạo session token random (KHÔNG dùng password làm cookie value)
  const token = randomToken(32);
  await env.KH_DB.prepare(
    `INSERT INTO session (token, expires_at) VALUES (?, datetime('now', '+${SESSION_HOURS} hours'))`
  ).bind(token).run();

  return json({ success: true }, 200, {
    'Set-Cookie': buildSessionCookie(token, SESSION_HOURS)
  });
}
