// POST /api/kh-logout
// Xoá session token khỏi D1 + clear cookie

import { json, readCookie, clearSessionCookie, COOKIE_NAME } from '../_lib.js';

export async function onRequestPost({ request, env }) {
  const token = readCookie(request, COOKIE_NAME);
  if (token) {
    await env.KH_DB.prepare(`DELETE FROM session WHERE token = ?`).bind(token).run();
  }
  return json({ success: true }, 200, {
    'Set-Cookie': clearSessionCookie()
  });
}
