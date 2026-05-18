// Bài 14 — Shared helpers cho hệ thống duyệt chi
// Dùng DC_DB binding (abs-duyet-chi). Tách khỏi _lib.js (Bài 13 dùng KH_DB).

export const COOKIE_NAME_KT = 'kt_session';
export const SESSION_HOURS = 24;

export const NHOM_CHI = {
  'quang-cao': '🎯 Quảng cáo',
  'phan-mem': '💻 Phần mềm',
  'sample': '🧪 Sample',
  'van-hanh': '🏢 Vận hành'
};

export const LY_DO_TU_CHOI = {
  'het-ngan-sach': '💸 Hết ngân sách tháng này',
  'thieu-thong-tin': '📋 Thiếu thông tin / báo giá',
  'chua-can-thiet': '⏸ Chưa cần thiết — hoãn lại',
  'khac-goi-dien': '📞 Khác — gọi điện trao đổi'
};

// ─── Response helpers ────────────────────────────────────────────────────────
export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders }
  });
}

export function unauthorized() {
  return json({ success: false, error: 'Chưa đăng nhập' }, 401);
}

// ─── Cookie + session ────────────────────────────────────────────────────────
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
  return `${COOKIE_NAME_KT}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME_KT}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function requireKtAuth(request, env) {
  const token = readCookie(request, COOKIE_NAME_KT);
  if (!token) return null;
  await env.DC_DB.prepare(`DELETE FROM session_kt WHERE expires_at < datetime('now')`).run();
  const row = await env.DC_DB.prepare(
    `SELECT token FROM session_kt WHERE token = ? AND expires_at > datetime('now')`
  ).bind(token).first();
  return row ? token : null;
}

// ─── Crypto + compare ────────────────────────────────────────────────────────
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function randomToken(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ─── Sanitization ────────────────────────────────────────────────────────────
export function htmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function cleanText(s, maxLen = 500) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\x00-\x1F\x7F]/g, ' ').trim().slice(0, maxLen);
}

// Telegram dùng parse_mode HTML — htmlEscape ở trên đã đủ

// ─── Rate limit (D1-backed) ──────────────────────────────────────────────────
export async function rateLimit(env, ip, action, max, windowSeconds) {
  if (!ip) ip = 'unknown';
  const countRow = await env.DC_DB.prepare(
    `SELECT COUNT(*) AS c FROM rate_limit_dc WHERE ip = ? AND action = ? AND created_at > datetime('now', '-${windowSeconds} seconds')`
  ).bind(ip, action).first();
  if (countRow && countRow.c >= max) return false;
  await env.DC_DB.prepare(`INSERT INTO rate_limit_dc (ip, action) VALUES (?, ?)`).bind(ip, action).run();
  await env.DC_DB.prepare(`DELETE FROM rate_limit_dc WHERE created_at < datetime('now', '-1 day')`).run();
  return true;
}

export function getIp(request) {
  return request.headers.get('CF-Connecting-IP') ||
         request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
         'unknown';
}

// ─── Telegram API ────────────────────────────────────────────────────────────
export async function tgSendMessage(token, chatId, text, replyMarkup) {
  const body = { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

export async function tgEditMessage(token, chatId, messageId, text, replyMarkup) {
  const body = { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const res = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

export async function tgAnswerCallback(token, callbackQueryId, text) {
  return fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text: text || '' })
  });
}

// ─── ABS event logger ────────────────────────────────────────────────────────
// Gọi async, không block main flow. Lỗi → log console, không throw.
// 3 sự kiện hợp lệ: nv-nop | ceo-duyet | kt-nhan-tin
export async function absLog(env, buoc, payload) {
  if (!env.MA_BAI_ABS) {
    console.warn('ABS: MA_BAI_ABS chưa cấu hình, bỏ qua log');
    return;
  }
  try {
    const body = { ma_bai: env.MA_BAI_ABS, buoc };
    if (payload) body.payload = payload;
    const res = await fetch('https://abs.agentboss.vn/api/bai-14/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    console.log(`ABS log ${buoc}: ${res.status} ${text}`);
  } catch (e) {
    console.error(`ABS log ${buoc} failed:`, e.message);
  }
}

// ─── Format ──────────────────────────────────────────────────────────────────
export function formatVnd(n) {
  return Number(n || 0).toLocaleString('vi-VN') + ' đ';
}

export function nhomLabel(slug) {
  return NHOM_CHI[slug] || slug;
}

export function lyDoLabel(slug) {
  return LY_DO_TU_CHOI[slug] || slug;
}
