// Helper xác thực RIÊNG cho Timeline chiến lược (/chien-luoc).
// Tách hẳn khỏi Sổ khách hàng: cookie riêng + bảng phiên riêng (tl_session) + mật khẩu riêng (TL_PASSWORD).
import { readCookie } from './_lib.js';

export const TL_COOKIE = 'tl_session';
export const TL_HOURS = 24;

export function buildTlCookie(token, hours = TL_HOURS) {
  const maxAge = hours * 3600;
  return `${TL_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearTlCookie() {
  return `${TL_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function requireTlAuth(request, env) {
  const token = readCookie(request, TL_COOKIE);
  if (!token) return null;
  await env.KH_DB.prepare(`DELETE FROM tl_session WHERE expires_at < datetime('now')`).run();
  const row = await env.KH_DB.prepare(
    `SELECT token FROM tl_session WHERE token = ? AND expires_at > datetime('now')`
  ).bind(token).first();
  return row ? token : null;
}
