// POST /api/cr-set-password — đặt mật khẩu qua link mời hoặc link reset
// Dùng chung cho cả 2 luồng: kích hoạt lần đầu + quên mật khẩu.
import { json, getIp, rateLimit, buildSessionCookie, SESSION_HOURS } from '../_lib.js';
import { hashPassword, isValidPassword, createUserSession } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  if (!await rateLimit(env, ip, 'cr-set-password', 10, 300)) {
    return json({ success: false, error: 'Quá nhiều lần thử. Vui lòng chờ.' }, 429);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const token = (typeof body.token === 'string' ? body.token : '').trim();
  const password = body.password;
  if (!isValidPassword(password)) {
    return json({ success: false, error: 'Mật khẩu phải từ 8 ký tự trở lên' }, 400);
  }

  const row = await env.KH_DB.prepare(
    `SELECT nhan_vien_id FROM loi_moi
      WHERE token = ? AND da_dung = 0 AND expires_at > datetime('now')`
  ).bind(token).first();
  if (!row) return json({ success: false, error: 'Link đã hết hạn hoặc đã được dùng. Hãy yêu cầu link mới.' }, 400);

  const { hash, salt } = await hashPassword(password);
  await env.KH_DB.prepare(
    `UPDATE nhan_vien SET mat_khau_hash = ?, mat_khau_salt = ?, trang_thai = 'hoat_dong', updated_at = datetime('now') WHERE id = ?`
  ).bind(hash, salt, row.nhan_vien_id).run();

  // Hủy mọi link mời/reset còn chờ của người này (đã đặt mật khẩu rồi)
  await env.KH_DB.prepare(`UPDATE loi_moi SET da_dung = 1 WHERE nhan_vien_id = ?`).bind(row.nhan_vien_id).run();

  // Đăng nhập luôn cho mượt
  const sToken = await createUserSession(env, row.nhan_vien_id, SESSION_HOURS);
  return json({ success: true }, 200, { 'Set-Cookie': buildSessionCookie(sToken, SESSION_HOURS) });
}
