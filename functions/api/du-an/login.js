// POST /api/du-an/login — đăng nhập trang theo dõi dự án.
import {
  json, getIp, rateLimit, timingSafeEqual, randomToken,
  buildSessionCookie, SESSION_HOURS
} from '../../_lib-du.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  const ok = await rateLimit(env, ip, 'du-login', 5, 60);
  if (!ok) return json({ success: false, error: 'Quá nhiều lần thử. Chờ 1 phút rồi thử lại.' }, 429);

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const password = typeof body.password === 'string' ? body.password : '';
  const expected = env.DUAN_PASS || '';
  if (!expected) return json({ success: false, error: 'Hệ thống chưa cấu hình mật khẩu. Liên hệ admin.' }, 500);
  if (!timingSafeEqual(password, expected)) return json({ success: false, error: 'Sai mật khẩu' }, 401);

  const token = randomToken(32);
  await env.DUAN_DB.prepare(
    `INSERT INTO session_du (token, expires_at) VALUES (?, datetime('now', '+${SESSION_HOURS} hours'))`
  ).bind(token).run();

  return json({ success: true }, 200, { 'Set-Cookie': buildSessionCookie(token, SESSION_HOURS) });
}
