// POST /api/cr-rule-save — tạo/sửa luật chia đơn (chỉ admin)
import { json, cleanText } from '../_lib.js';
import { requireAdmin, RULE_FIELDS, RULE_OPS, isValidNhom } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const truong = body.truong;
  const toanTu = body.toan_tu;
  if (!RULE_FIELDS.includes(truong)) return json({ success: false, error: 'Trường xét không hợp lệ' }, 400);
  if (!RULE_OPS.includes(toanTu)) return json({ success: false, error: 'Toán tử không hợp lệ' }, 400);

  const giaTriDk = cleanText(body.gia_tri_dk, 120);
  const ganNhom = typeof body.gan_nhom === 'string' ? body.gan_nhom : '';
  if (ganNhom && !isValidNhom(ganNhom)) return json({ success: false, error: 'Nhóm gán không hợp lệ' }, 400);
  const ganNguoiId = body.gan_nguoi_id ? parseInt(body.gan_nguoi_id, 10) : null;
  if (!ganNhom && !ganNguoiId) return json({ success: false, error: 'Phải gán ít nhất 1 nhóm hoặc 1 người' }, 400);

  const ten = cleanText(body.ten, 100);
  let thuTu = parseInt(body.thu_tu, 10); if (!Number.isFinite(thuTu)) thuTu = 100;
  const bat = body.bat === 0 || body.bat === false ? 0 : 1;
  const id = body.id ? parseInt(body.id, 10) : 0;

  if (id) {
    await env.KH_DB.prepare(
      `UPDATE phan_cong_rule SET ten=?, truong=?, toan_tu=?, gia_tri_dk=?, gan_nhom=?, gan_nguoi_id=?, thu_tu=?, bat=? WHERE id=?`
    ).bind(ten, truong, toanTu, giaTriDk, ganNhom, ganNguoiId, thuTu, bat, id).run();
    return json({ success: true, id });
  }
  const res = await env.KH_DB.prepare(
    `INSERT INTO phan_cong_rule (ten, truong, toan_tu, gia_tri_dk, gan_nhom, gan_nguoi_id, thu_tu, bat)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(ten, truong, toanTu, giaTriDk, ganNhom, ganNguoiId, thuTu, bat).run();
  return json({ success: true, id: res.meta?.last_row_id });
}
