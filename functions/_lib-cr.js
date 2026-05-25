// Bài 19 — Lõi auth nhiều người cho CRM DAKUHO
// Dùng lại các helper chung của Bài 13 (_lib.js) + thêm: hash mật khẩu,
// đăng nhập theo email, session gắn user, kiểm tra vai trò/nhóm.

import {
  COOKIE_NAME, SESSION_HOURS, json, readCookie, randomToken, timingSafeEqual, isValidEmail
} from './_lib.js';

// 5 nhóm chức năng DAKUHO — dùng cho dropdown tạo tài khoản + bộ lọc "việc của nhóm tôi"
export const NHOM_LIST = [
  'IDea',
  'Designer',
  'Support – Tin nhắn',
  'Support – Custom đơn',
  'Support – Đặt & xử lý đơn'
];

export function isValidNhom(n) {
  return NHOM_LIST.includes(n);
}

// 4 cột pipeline = trạng thái đơn Etsy của DAKUHO
export const STAGE_LIST = ['Đã nhận đơn', 'Đang xử lý', 'Đã giao', 'Đã hoàn thành'];
export function isValidStage(s) {
  return STAGE_LIST.includes(s);
}

// ─── Bộ máy luật chia đơn tự động ─────────────────────────────────────────────
// Trường xét được + toán tử cho phép (dùng để validate ở API + hiển thị ở UI)
export const RULE_FIELDS = ['shop', 'quoc_gia', 'can_custom', 'gia_tri', 'nguon'];
export const RULE_OPS = ['=', 'contains', '>=', '<='];

function matchRule(val, op, cond) {
  switch (op) {
    case '=':        return String(val == null ? '' : val).trim().toLowerCase() === String(cond).trim().toLowerCase();
    case 'contains': return String(val == null ? '' : val).toLowerCase().includes(String(cond).toLowerCase());
    case '>=':       return (Number(val) || 0) >= (Number(cond) || 0);
    case '<=':       return (Number(val) || 0) <= (Number(cond) || 0);
    default:         return false;
  }
}

// Chạy luật trên 1 đơn (rec có các khóa: shop, quoc_gia, can_custom, gia_tri, nguon)
// Trả {nhom, nguoi_id} của luật ĐẦU TIÊN khớp (theo thu_tu). Không khớp → rỗng.
export async function applyRules(env, rec) {
  const { results } = await env.KH_DB.prepare(
    `SELECT truong, toan_tu, gia_tri_dk, gan_nhom, gan_nguoi_id
       FROM phan_cong_rule WHERE bat = 1 ORDER BY thu_tu ASC, id ASC`
  ).all();
  for (const r of results) {
    if (matchRule(rec[r.truong], r.toan_tu, r.gia_tri_dk)) {
      return { nhom: r.gan_nhom || '', nguoi_id: r.gan_nguoi_id || null };
    }
  }
  return { nhom: '', nguoi_id: null };
}

// ─── Hex <-> bytes ────────────────────────────────────────────────────────────
function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}
function hexToBytes(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) arr[i] = parseInt(hex.substr(i * 2, 2), 16);
  return arr;
}

// ─── Hash mật khẩu (PBKDF2-SHA256, Web Crypto — có sẵn trên Cloudflare) ────────
// Trả {hash, salt} dạng hex. Nếu truyền saltHex → dùng lại salt đó (để verify).
export async function hashPassword(password, saltHex) {
  const enc = new TextEncoder();
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial, 256
  );
  return { hash: bytesToHex(new Uint8Array(bits)), salt: bytesToHex(salt) };
}

export async function verifyPassword(password, saltHex, hashHex) {
  if (!saltHex || !hashHex) return false;
  const { hash } = await hashPassword(password, saltHex);
  return timingSafeEqual(hash, hashHex);
}

// Mật khẩu hợp lệ: >= 8 ký tự, <= 100
export function isValidPassword(s) {
  return typeof s === 'string' && s.length >= 8 && s.length <= 100;
}

// ─── Session gắn với user ─────────────────────────────────────────────────────
export async function createUserSession(env, nhanVienId, hours = SESSION_HOURS) {
  const token = randomToken(32);
  await env.KH_DB.prepare(
    `INSERT INTO session (token, expires_at, nhan_vien_id)
     VALUES (?, datetime('now', '+${hours} hours'), ?)`
  ).bind(token, nhanVienId).run();
  return token;
}

// Trả về user đang đăng nhập (kèm vai_tro, nhom) hoặc null.
// Tài khoản bị khóa → coi như chưa đăng nhập.
export async function getUser(request, env) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return null;

  await env.KH_DB.prepare(
    `DELETE FROM session WHERE expires_at < datetime('now')`
  ).run();

  const row = await env.KH_DB.prepare(
    `SELECT nv.id, nv.ho_ten, nv.email, nv.nhom, nv.vai_tro, nv.la_quan_ly, nv.trang_thai
       FROM session s JOIN nhan_vien nv ON nv.id = s.nhan_vien_id
      WHERE s.token = ? AND s.expires_at > datetime('now')`
  ).bind(token).first();

  if (!row || row.trang_thai !== 'hoat_dong') return null;
  return row;
}

// Bắt buộc đăng nhập — trả {user} hoặc {error: Response}
export async function requireUser(request, env) {
  const user = await getUser(request, env);
  if (!user) return { error: json({ success: false, error: 'Chưa đăng nhập' }, 401) };
  return { user };
}

// Bắt buộc là admin (Sếp)
export async function requireAdmin(request, env) {
  const { user, error } = await requireUser(request, env);
  if (error) return { error };
  if (user.vai_tro !== 'admin') {
    return { error: json({ success: false, error: 'Chỉ Sếp (admin) được phép' }, 403) };
  }
  return { user };
}

// ─── Token mời / reset ────────────────────────────────────────────────────────
// Tạo token 1 lần dùng, mặc định hết hạn sau 48 giờ.
export async function createInviteToken(env, nhanVienId, loai, hours = 48) {
  const token = randomToken(32);
  await env.KH_DB.prepare(
    `INSERT INTO loi_moi (token, nhan_vien_id, loai, expires_at)
     VALUES (?, ?, ?, datetime('now', '+${hours} hours'))`
  ).bind(token, nhanVienId, loai).run();
  return token;
}

// Đọc token còn hiệu lực (chưa dùng, chưa hết hạn). Trả row loi_moi + nhan_vien_id, hoặc null.
export async function readInviteToken(env, token, loai) {
  if (!token) return null;
  return await env.KH_DB.prepare(
    `SELECT * FROM loi_moi
      WHERE token = ? AND loai = ? AND da_dung = 0 AND expires_at > datetime('now')`
  ).bind(token, loai).first();
}

export async function consumeInviteToken(env, token) {
  await env.KH_DB.prepare(`UPDATE loi_moi SET da_dung = 1 WHERE token = ?`).bind(token).run();
}

// ─── Gửi mail mời / đặt lại mật khẩu (Resend, domain anhducceo.com đã verify) ──
const FROM_EMAIL = 'crm@anhducceo.com';
const FROM_NAME = 'CRM DAKUHO';
const BRAND = '#F1641E'; // cam Etsy — kênh bán chính của DAKUHO

export async function sendAuthEmail(env, { to, hoTen, link, loai }) {
  const resendKey = env.RESEND_API_KEY;
  if (!resendKey) return false;

  const isInvite = loai === 'moi';
  const subject = isInvite
    ? 'Mời bạn kích hoạt tài khoản CRM DAKUHO'
    : 'Đặt lại mật khẩu CRM DAKUHO';
  const tieuDe = isInvite ? 'Chào mừng vào CRM DAKUHO' : 'Đặt lại mật khẩu';
  const loiNhan = isInvite
    ? 'Bạn được mời tham gia hệ thống CRM của DAKUHO. Bấm nút bên dưới để đặt mật khẩu và kích hoạt tài khoản:'
    : 'Bạn (hoặc quản trị viên) vừa yêu cầu đặt lại mật khẩu CRM DAKUHO. Bấm nút bên dưới để đặt mật khẩu mới:';
  const nutChu = isInvite ? 'Đặt mật khẩu & kích hoạt' : 'Đặt lại mật khẩu';

  const html = `<!DOCTYPE html><html lang="vi"><body style="margin:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)">
<tr><td style="background:${BRAND};padding:28px 32px;color:#fff;font-size:20px;font-weight:700">CRM DAKUHO</td></tr>
<tr><td style="padding:32px">
<h1 style="margin:0 0 8px;font-size:22px;color:#18181b">${tieuDe}</h1>
<p style="margin:0 0 4px;color:#52525b;font-size:15px">Chào ${escapeHtml(hoTen)},</p>
<p style="margin:16px 0;color:#52525b;font-size:15px;line-height:1.6">${loiNhan}</p>
<p style="margin:28px 0"><a href="${link}" style="background:${BRAND};color:#fff;text-decoration:none;padding:14px 28px;border-radius:10px;font-weight:600;font-size:15px;display:inline-block">${nutChu}</a></p>
<p style="margin:16px 0 0;color:#a1a1aa;font-size:13px;line-height:1.6">Link này chỉ dùng được 1 lần và sẽ hết hạn sau 48 giờ. Nếu bạn không yêu cầu, hãy bỏ qua mail này.</p>
</td></tr>
<tr><td style="padding:18px 32px;background:#fafafa;color:#a1a1aa;font-size:12px">DAKUHO · Hệ thống nội bộ — Tạo trong khóa Agent Boss Starter</td></tr>
</table></td></tr></table></body></html>`;

  const text = `${tieuDe}\n\nChào ${hoTen},\n\n${loiNhan}\n\n${link}\n\nLink chỉ dùng 1 lần, hết hạn sau 48 giờ.\n\nCRM DAKUHO`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${FROM_NAME} <${FROM_EMAIL}>`, to: [to], reply_to: FROM_EMAIL, subject, html, text })
  });
  return res.ok;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ─── Cài đặt key/value ────────────────────────────────────────────────────────
export async function getSetting(env, khoa, mac_dinh = '') {
  const row = await env.KH_DB.prepare(`SELECT gia_tri FROM cai_dat WHERE khoa = ?`).bind(khoa).first();
  return row ? row.gia_tri : mac_dinh;
}
export async function setSetting(env, khoa, gia_tri) {
  await env.KH_DB.prepare(
    `INSERT INTO cai_dat (khoa, gia_tri, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri, updated_at = datetime('now')`
  ).bind(khoa, String(gia_tri)).run();
}

// Email "thật": hợp lệ + KHÔNG phải email ẩn @etsy.com
export function isRealEmail(email) {
  const e = (email || '').trim().toLowerCase();
  return isValidEmail(e) && !e.endsWith('@etsy.com') && !e.endsWith('.etsy.com');
}

// ─── Mail trạng thái đơn cho khách (tiếng Anh — khách Etsy quốc tế) ────────────
const STATUS_MSG = {
  'Đã nhận đơn':   { subject: 'We’ve received your order', head: 'Order received', body: 'Thank you for your order! We’ve received it and it’s now in our queue.' },
  'Đang xử lý':    { subject: 'Your order is being prepared', head: 'In production', body: 'Good news — your order is now being prepared and produced by our team.' },
  'Đã giao':       { subject: 'Your order has shipped', head: 'Shipped', body: 'Your order is on its way! Thank you for your patience.' },
  'Đã hoàn thành': { subject: 'Your order is complete', head: 'Completed', body: 'Your order is complete. We hope you love it — a review would mean a lot to us!' }
};

export async function sendStatusEmail(env, { to, hoTen, status, maDon }) {
  const resendKey = env.RESEND_API_KEY;
  if (!resendKey) return false;
  const msg = STATUS_MSG[status];
  if (!msg) return false;

  const ref = maDon ? ` (Order ${escapeHtml(maDon)})` : '';
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 0"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.06)">
<tr><td style="background:${BRAND};padding:26px 32px;color:#fff;font-size:20px;font-weight:700">DAKUHO</td></tr>
<tr><td style="padding:32px">
<div style="display:inline-block;background:#fff7ed;color:${BRAND};font-weight:600;font-size:13px;padding:6px 12px;border-radius:999px;margin-bottom:14px">${escapeHtml(msg.head)}</div>
<h1 style="margin:0 0 10px;font-size:22px;color:#18181b">Hi ${escapeHtml(hoTen || 'there')},</h1>
<p style="margin:0;color:#52525b;font-size:15px;line-height:1.6">${msg.body}${ref}</p>
</td></tr>
<tr><td style="padding:18px 32px;background:#fafafa;color:#a1a1aa;font-size:12px">DAKUHO · This is an automated order update.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Hi ${hoTen || 'there'},\n\n${msg.body}${ref}\n\nDAKUHO`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `DAKUHO <donhang@anhducceo.com>`, to: [to], subject: msg.subject + ref, html, text })
  });
  return res.ok;
}
