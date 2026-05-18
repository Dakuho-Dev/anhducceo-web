// Shared helpers cho Bài 13 — Sổ khách hàng OEM
// Các route /api/kh-* import từ đây qua relative path.

export const COOKIE_NAME = 'kh_session';
export const SESSION_HOURS = 24;

// ─── Response helpers ────────────────────────────────────────────────────────
export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

export function unauthorized() {
  return json({ success: false, error: 'Chưa đăng nhập' }, 401);
}

// ─── Cookie parse ────────────────────────────────────────────────────────────
export function readCookie(request, name) {
  const cookie = request.headers.get('Cookie') || '';
  for (const part of cookie.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v || '');
  }
  return null;
}

export function buildSessionCookie(token, hours = SESSION_HOURS) {
  const maxAge = hours * 3600;
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

// ─── Session check ───────────────────────────────────────────────────────────
export async function requireAuth(request, env) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return null;

  // Cleanup expired sessions opportunistically
  await env.KH_DB.prepare(
    `DELETE FROM session WHERE expires_at < datetime('now')`
  ).run();

  const row = await env.KH_DB.prepare(
    `SELECT token FROM session WHERE token = ? AND expires_at > datetime('now')`
  ).bind(token).first();

  return row ? token : null;
}

// ─── Constant-time string compare ────────────────────────────────────────────
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// ─── Random token (hex) ──────────────────────────────────────────────────────
export function randomToken(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ─── HTML escape ─────────────────────────────────────────────────────────────
export function htmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ─── Rate limit (D1-backed) ──────────────────────────────────────────────────
// max: số request tối đa trong windowSeconds. Trả về true nếu CÒN trong limit.
export async function rateLimit(env, ip, action, max, windowSeconds) {
  if (!ip) ip = 'unknown';

  // Đếm request trong window
  const since = `datetime('now', '-${windowSeconds} seconds')`;
  const countRow = await env.KH_DB.prepare(
    `SELECT COUNT(*) AS c FROM rate_limit WHERE ip = ? AND action = ? AND created_at > ${since}`
  ).bind(ip, action).first();

  if (countRow && countRow.c >= max) return false;

  // Ghi attempt + dọn dẹp records cũ
  await env.KH_DB.prepare(
    `INSERT INTO rate_limit (ip, action) VALUES (?, ?)`
  ).bind(ip, action).run();

  // Dọn record cũ hơn 1 ngày (opportunistic)
  await env.KH_DB.prepare(
    `DELETE FROM rate_limit WHERE created_at < datetime('now', '-1 day')`
  ).run();

  return true;
}

// ─── Get client IP ───────────────────────────────────────────────────────────
export function getIp(request) {
  return request.headers.get('CF-Connecting-IP') ||
         request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
         'unknown';
}

// ─── Validation helpers ──────────────────────────────────────────────────────
export function isValidEmail(s) {
  return typeof s === 'string' && /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(s) && s.length <= 100;
}

export function isValidPhone(s) {
  return typeof s === 'string' && /^[0-9 +().-]{8,20}$/.test(s);
}

export function cleanText(s, maxLen = 200) {
  if (typeof s !== 'string') return '';
  // Strip control chars + trim + cắt độ dài
  return s.replace(/[\x00-\x1F\x7F]/g, ' ').trim().slice(0, maxLen);
}
