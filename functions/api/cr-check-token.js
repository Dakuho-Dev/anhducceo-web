// GET /api/cr-check-token?token=... — kiểm tra link mời/reset còn dùng được không
// Trả tên + loại để trang đặt mật khẩu hiển thị đúng.
import { json } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  const token = (new URL(request.url).searchParams.get('token') || '').trim();
  if (!token) return json({ success: false, error: 'Thiếu mã' }, 400);

  const row = await env.KH_DB.prepare(
    `SELECT lm.loai, nv.ho_ten, nv.email
       FROM loi_moi lm JOIN nhan_vien nv ON nv.id = lm.nhan_vien_id
      WHERE lm.token = ? AND lm.da_dung = 0 AND lm.expires_at > datetime('now')`
  ).bind(token).first();

  if (!row) return json({ success: false, error: 'Link đã hết hạn hoặc đã được dùng.' }, 400);
  return json({ success: true, ho_ten: row.ho_ten, email: row.email, loai: row.loai });
}
