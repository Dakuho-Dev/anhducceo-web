// POST /api/cr-nv-update — sửa / khóa / mở / gửi lại link cho nhân viên (chỉ admin)
import { json, cleanText } from '../_lib.js';
import { requireAdmin, isValidNhom, createInviteToken, sendAuthEmail } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { user, error } = await requireAdmin(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  if (!id) return json({ success: false, error: 'Thiếu id' }, 400);

  const target = await env.KH_DB.prepare(`SELECT * FROM nhan_vien WHERE id = ?`).bind(id).first();
  if (!target) return json({ success: false, error: 'Không tìm thấy nhân viên' }, 404);

  const action = body.action;

  if (action === 'khoa') {
    if (target.id === user.id) return json({ success: false, error: 'Không thể tự khóa chính mình' }, 400);
    await env.KH_DB.prepare(`UPDATE nhan_vien SET trang_thai = 'khoa', updated_at = datetime('now') WHERE id = ?`).bind(id).run();
    await env.KH_DB.prepare(`DELETE FROM session WHERE nhan_vien_id = ?`).bind(id).run();
    return json({ success: true });
  }

  if (action === 'mo') {
    const tt = target.mat_khau_hash ? 'hoat_dong' : 'cho_kich_hoat';
    await env.KH_DB.prepare(`UPDATE nhan_vien SET trang_thai = ?, updated_at = datetime('now') WHERE id = ?`).bind(tt, id).run();
    return json({ success: true });
  }

  if (action === 'gui-lai-moi') {
    const loai = target.mat_khau_hash ? 'reset' : 'moi';
    const token = await createInviteToken(env, id, loai, 48);
    const link = new URL(request.url).origin + '/crm/dat-mat-khau/?token=' + token;
    const sent = await sendAuthEmail(env, { to: target.email, hoTen: target.ho_ten, link, loai });
    return json({ success: true, mail_sent: sent, link: sent ? null : link });
  }

  // Mặc định: sửa thông tin
  const hoTen = body.ho_ten != null ? cleanText(body.ho_ten, 100) || target.ho_ten : target.ho_ten;
  const nhom = body.nhom != null ? String(body.nhom) : target.nhom;
  const vaiTro = body.vai_tro === 'admin' ? 'admin' : (body.vai_tro === 'nhanvien' ? 'nhanvien' : target.vai_tro);
  const laQL = body.la_quan_ly != null ? (body.la_quan_ly ? 1 : 0) : target.la_quan_ly;

  if (vaiTro === 'nhanvien' && nhom && !isValidNhom(nhom)) {
    return json({ success: false, error: 'Nhóm không hợp lệ' }, 400);
  }

  // Không cho hạ quyền admin cuối cùng → tránh khóa cứng hệ thống
  if (target.vai_tro === 'admin' && vaiTro !== 'admin') {
    const cnt = await env.KH_DB.prepare(
      `SELECT COUNT(*) AS c FROM nhan_vien WHERE vai_tro = 'admin' AND trang_thai != 'khoa'`
    ).first();
    if (cnt.c <= 1) return json({ success: false, error: 'Phải còn ít nhất 1 admin trong hệ thống' }, 400);
  }

  await env.KH_DB.prepare(
    `UPDATE nhan_vien SET ho_ten = ?, nhom = ?, vai_tro = ?, la_quan_ly = ?, updated_at = datetime('now') WHERE id = ?`
  ).bind(hoTen, nhom, vaiTro, laQL, id).run();
  return json({ success: true });
}
