// POST /api/tl-logout — đăng xuất Timeline
import { json, readCookie } from '../_lib.js';
import { clearTlCookie, TL_COOKIE } from '../_tl.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, TL_COOKIE);
  if (token) await env.KH_DB.prepare(`DELETE FROM tl_session WHERE token = ?`).bind(token).run();
  return json({ success: true }, 200, { 'Set-Cookie': clearTlCookie() });
}
