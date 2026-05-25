// POST /api/cr-kh-import — nhập nhiều đơn từ Excel/CSV Etsy
// Client gửi mảng rows đã tách cột. Server: lọc trùng (email/SĐT/mã đơn) + chạy luật chia đơn + lưu.
import { json, cleanText, isValidEmail, isValidPhone } from '../_lib.js';
import { requireUser, STAGE_LIST, applyRules } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { error } = await requireUser(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
  if (!rows.length) return json({ success: false, error: 'Không có dòng nào để nhập' }, 400);

  let added = 0, dup = 0, skip = 0;
  const stage0 = STAGE_LIST[0];

  for (const row of rows) {
    const hoTen = cleanText(row.ho_ten, 100);
    if (!hoTen) { skip++; continue; }

    let email = (typeof row.email === 'string' ? row.email : '').trim().toLowerCase();
    if (email && !isValidEmail(email)) email = '';
    let dienThoai = (typeof row.dien_thoai === 'string' ? row.dien_thoai : '').trim();
    if (dienThoai && !isValidPhone(dienThoai)) dienThoai = '';
    const maDon = cleanText(row.ma_don, 60);

    // Lọc trùng: trùng email HOẶC SĐT HOẶC mã đơn (chỉ xét các giá trị khác rỗng)
    if (email || dienThoai || maDon) {
      const existing = await env.KH_DB.prepare(
        `SELECT id FROM khach_hang WHERE
            (?1 != '' AND email = ?1) OR
            (?2 != '' AND dien_thoai = ?2) OR
            (?3 != '' AND ma_don = ?3) LIMIT 1`
      ).bind(email, dienThoai, maDon).first();
      if (existing) { dup++; continue; }
    }

    let giaTri = parseInt(row.gia_tri, 10);
    if (!Number.isFinite(giaTri) || giaTri < 0) giaTri = 0;
    const shop = cleanText(row.shop, 80);
    const quocGia = cleanText(row.quoc_gia, 60);
    const hanShip = cleanText(row.han_ship, 20);
    const canCustom = row.can_custom ? 1 : 0;
    const ghiChu = cleanText(row.ghi_chu, 1000);

    const kq = await applyRules(env, { shop, quoc_gia: quocGia, can_custom: canCustom, gia_tri: giaTri, nguon: 'etsy-import' });

    const res = await env.KH_DB.prepare(
      `INSERT INTO khach_hang (ho_ten, email, dien_thoai, gia_tri, trang_thai, nhom_phu_trach,
              nguoi_phu_trach_id, shop, can_custom, ma_don, quoc_gia, han_ship, ghi_chu, nguon, last_activity_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'etsy-import', datetime('now'))`
    ).bind(hoTen, email, dienThoai, giaTri, stage0, kq.nhom || '', kq.nguoi_id || null, shop, canCustom, maDon, quocGia, hanShip, ghiChu).run();

    await env.KH_DB.prepare(
      `INSERT INTO hoat_dong (khach_hang_id, loai, noi_dung) VALUES (?, 'tao', 'Nhập từ Etsy/Excel')`
    ).bind(res.meta?.last_row_id).run();
    added++;
  }

  return json({ success: true, added, dup, skip });
}
