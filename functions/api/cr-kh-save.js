// POST /api/cr-kh-save — tạo mới hoặc sửa 1 khách/đơn
import { json, cleanText, isValidEmail, isValidPhone } from '../_lib.js';
import { requireUser, isValidNhom, isValidStage, STAGE_LIST, applyRules,
         getSetting, isRealEmail, sendStatusEmail } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { error } = await requireUser(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const hoTen = cleanText(body.ho_ten, 100);
  if (!hoTen) return json({ success: false, error: 'Thiếu tên khách' }, 400);

  const email = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
  if (email && !isValidEmail(email)) return json({ success: false, error: 'Email không hợp lệ' }, 400);

  const dienThoai = (typeof body.dien_thoai === 'string' ? body.dien_thoai : '').trim();
  if (dienThoai && !isValidPhone(dienThoai)) return json({ success: false, error: 'SĐT không hợp lệ' }, 400);

  let giaTri = parseInt(body.gia_tri, 10);
  if (!Number.isFinite(giaTri) || giaTri < 0) giaTri = 0;

  let trangThai = typeof body.trang_thai === 'string' ? body.trang_thai : STAGE_LIST[0];
  if (!isValidStage(trangThai)) trangThai = STAGE_LIST[0];

  const nhomPt = typeof body.nhom_phu_trach === 'string' ? body.nhom_phu_trach : '';
  if (nhomPt && !isValidNhom(nhomPt)) return json({ success: false, error: 'Nhóm phụ trách không hợp lệ' }, 400);

  const nguoiPtId = body.nguoi_phu_trach_id ? parseInt(body.nguoi_phu_trach_id, 10) : null;
  const shop = cleanText(body.shop, 80);
  const canCustom = body.can_custom ? 1 : 0;
  const maDon = cleanText(body.ma_don, 60);
  const quocGia = cleanText(body.quoc_gia, 60);
  const ghiChu = cleanText(body.ghi_chu, 1000);
  const nguon = cleanText(body.nguon, 40) || 'thu-cong';
  const hanShip = cleanText(body.han_ship, 20);

  const id = body.id ? parseInt(body.id, 10) : 0;

  if (id) {
    const old = await env.KH_DB.prepare(
      `SELECT trang_thai, ho_ten, email, ma_don FROM khach_hang WHERE id = ?`
    ).bind(id).first();
    if (!old) return json({ success: false, error: 'Không tìm thấy đơn' }, 404);
    await env.KH_DB.prepare(
      `UPDATE khach_hang SET ho_ten=?, email=?, dien_thoai=?, gia_tri=?, trang_thai=?,
              nhom_phu_trach=?, nguoi_phu_trach_id=?, shop=?, can_custom=?, ma_don=?, quoc_gia=?,
              han_ship=?, ghi_chu=?, updated_at=datetime('now'), last_activity_at=datetime('now')
        WHERE id=?`
    ).bind(hoTen, email, dienThoai, giaTri, trangThai, nhomPt, nguoiPtId, shop, canCustom, maDon, quocGia, hanShip, ghiChu, id).run();

    // Đổi trạng thái khi sửa → mail báo khách (nếu bật + email thật)
    let mailed = false;
    if (old.trang_thai !== trangThai) {
      await env.KH_DB.prepare(
        `INSERT INTO hoat_dong (khach_hang_id, loai, noi_dung) VALUES (?, 'trang_thai', ?)`
      ).bind(id, `Chuyển sang "${trangThai}"`).run();
      const autoOn = (await getSetting(env, 'mail_auto', '1')) === '1';
      if (autoOn && isRealEmail(email)) {
        mailed = await sendStatusEmail(env, { to: email, hoTen, status: trangThai, maDon });
      }
    }
    return json({ success: true, id, mailed });
  }

  // Tạo mới: nếu chưa gán nhóm/người → chạy luật chia đơn tự động
  let finalNhom = nhomPt, finalNguoi = nguoiPtId;
  if (!finalNhom && !finalNguoi) {
    const kq = await applyRules(env, { shop, quoc_gia: quocGia, can_custom: canCustom, gia_tri: giaTri, nguon });
    finalNhom = kq.nhom || ''; finalNguoi = kq.nguoi_id || null;
  }

  const res = await env.KH_DB.prepare(
    `INSERT INTO khach_hang (ho_ten, email, dien_thoai, gia_tri, trang_thai, nhom_phu_trach,
            nguoi_phu_trach_id, shop, can_custom, ma_don, quoc_gia, han_ship, ghi_chu, nguon, last_activity_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).bind(hoTen, email, dienThoai, giaTri, trangThai, finalNhom, finalNguoi, shop, canCustom, maDon, quocGia, hanShip, ghiChu, nguon).run();
  const newId = res.meta?.last_row_id;

  await env.KH_DB.prepare(
    `INSERT INTO hoat_dong (khach_hang_id, loai, noi_dung) VALUES (?, 'tao', 'Tạo đơn mới')`
  ).bind(newId).run();

  return json({ success: true, id: newId });
}
