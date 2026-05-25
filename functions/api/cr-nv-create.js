// POST /api/cr-nv-create — tạo tài khoản nhân viên + gửi mail mời (chỉ admin)
import { json, isValidEmail, cleanText } from '../_lib.js';
import { requireAdmin, isValidNhom, createInviteToken, sendAuthEmail } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const hoTen = cleanText(body.ho_ten, 100);
  const email = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
  const vaiTro = body.vai_tro === 'admin' ? 'admin' : 'nhanvien';
  const nhom = typeof body.nhom === 'string' ? body.nhom : '';

  if (!hoTen) return json({ success: false, error: 'Thiếu họ tên' }, 400);
  if (!isValidEmail(email)) return json({ success: false, error: 'Email không hợp lệ' }, 400);
  if (vaiTro === 'nhanvien' && !isValidNhom(nhom)) {
    return json({ success: false, error: 'Vui lòng chọn nhóm hợp lệ' }, 400);
  }

  const dup = await env.KH_DB.prepare(`SELECT id FROM nhan_vien WHERE email = ?`).bind(email).first();
  if (dup) return json({ success: false, error: 'Email này đã có tài khoản' }, 409);

  const res = await env.KH_DB.prepare(
    `INSERT INTO nhan_vien (ho_ten, email, nhom, vai_tro) VALUES (?, ?, ?, ?)`
  ).bind(hoTen, email, vaiTro === 'admin' ? nhom : nhom, vaiTro).run();
  const id = res.meta?.last_row_id;

  const token = await createInviteToken(env, id, 'moi', 48);
  const link = new URL(request.url).origin + '/crm/dat-mat-khau/?token=' + token;
  const sent = await sendAuthEmail(env, { to: email, hoTen, link, loai: 'moi' });

  // Nếu mail gửi lỗi, trả link để Sếp gửi tay cho nhân viên
  return json({ success: true, id, mail_sent: sent, link: sent ? null : link });
}
