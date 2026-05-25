// POST /api/cr-kh-move — đổi cột pipeline (kéo thả). Nhẹ, chỉ đổi trạng thái.
// (Mail tự động báo khách khi đổi trạng thái sẽ thêm ở Giai đoạn 3.)
import { json } from '../_lib.js';
import { requireUser, isValidStage } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { user, error } = await requireUser(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  const trangThai = body.trang_thai;
  if (!id || !isValidStage(trangThai)) return json({ success: false, error: 'Tham số không hợp lệ' }, 400);

  const old = await env.KH_DB.prepare(`SELECT trang_thai FROM khach_hang WHERE id = ?`).bind(id).first();
  if (!old) return json({ success: false, error: 'Không tìm thấy đơn' }, 404);
  if (old.trang_thai === trangThai) return json({ success: true });

  await env.KH_DB.prepare(
    `UPDATE khach_hang SET trang_thai=?, updated_at=datetime('now'), last_activity_at=datetime('now') WHERE id=?`
  ).bind(trangThai, id).run();

  await env.KH_DB.prepare(
    `INSERT INTO hoat_dong (khach_hang_id, loai, noi_dung) VALUES (?, 'trang_thai', ?)`
  ).bind(id, `${user.ho_ten} chuyển sang "${trangThai}"`).run();

  return json({ success: true });
}
