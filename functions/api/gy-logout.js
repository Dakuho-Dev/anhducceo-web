// POST /api/gy-logout — đăng xuất khu Góp ý.
import { json, readCookie, clearSessionCookie, COOKIE_NAME_GY } from '../_lib-gy.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, COOKIE_NAME_GY);
  if (token) {
    await env.GY_DB.prepare(`DELETE FROM session_gy WHERE token = ?`).bind(token).run();
  }
  return json({ success: true }, 200, { 'Set-Cookie': clearSessionCookie() });
}
