// POST /api/du-an/logout — đăng xuất, xóa session.
import { json, readCookie, clearSessionCookie, COOKIE_NAME_DU } from '../../_lib-du.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, COOKIE_NAME_DU);
  if (token) {
    await env.DUAN_DB.prepare(`DELETE FROM session_du WHERE token = ?`).bind(token).run();
  }
  return json({ success: true }, 200, { 'Set-Cookie': clearSessionCookie() });
}
