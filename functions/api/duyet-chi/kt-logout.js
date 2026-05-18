// POST /api/duyet-chi/kt-logout — xóa session kế toán

import { json, readCookie, clearSessionCookie, COOKIE_NAME_KT } from '../../_lib-dc.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, COOKIE_NAME_KT);
  if (token) {
    await env.DC_DB.prepare(`DELETE FROM session_kt WHERE token = ?`).bind(token).run();
  }
  return json({ success: true }, 200, { 'Set-Cookie': clearSessionCookie() });
}
