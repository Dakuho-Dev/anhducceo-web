// GET /api/gy-ds — (admin) danh sách kế hoạch + tiến độ + tổng hợp.
// GET /api/gy-ds?loi_moi=ID — (admin) xem lại transcript 1 nhân viên.
import { json, requireGyAuth, unauthorized } from '../_lib-gy.js';

export async function onRequestGet({ request, env }) {
  const auth = await requireGyAuth(request, env);
  if (!auth) return unauthorized();

  const url = new URL(request.url);
  const loiMoiId = url.searchParams.get('loi_moi');

  // Xem transcript 1 nhân viên
  if (loiMoiId) {
    const id = parseInt(loiMoiId, 10);
    if (!Number.isInteger(id)) return json({ success: false, error: 'ID không hợp lệ' }, 400);
    const lm = await env.GY_DB.prepare(
      `SELECT id, ten, vai_tro FROM loi_moi WHERE id = ?`
    ).bind(id).first();
    if (!lm) return json({ success: false, error: 'Không tìm thấy' }, 404);
    const msgs = await env.GY_DB.prepare(
      `SELECT vai_tro, noi_dung, created_at FROM tin_nhan WHERE loi_moi_id = ? ORDER BY id ASC`
    ).bind(id).all();
    return json({ success: true, nhan_vien: lm, tin_nhan: msgs.results || [] });
  }

  // Danh sách kế hoạch
  const plans = await env.GY_DB.prepare(
    `SELECT id, tieu_de, muc_tieu, trang_thai, created_at FROM ke_hoach ORDER BY id DESC`
  ).all();

  const result = [];
  for (const p of (plans.results || [])) {
    const invites = await env.GY_DB.prepare(
      `SELECT id, ten, email, vai_tro, trang_thai, so_luot, completed_at FROM loi_moi WHERE ke_hoach_id = ? ORDER BY id ASC`
    ).bind(p.id).all();
    const th = await env.GY_DB.prepare(
      `SELECT noi_dung, created_at FROM tong_hop WHERE ke_hoach_id = ? ORDER BY id DESC LIMIT 1`
    ).bind(p.id).first();
    const list = invites.results || [];
    result.push({
      ...p,
      tong_so: list.length,
      so_xong: list.filter(x => x.trang_thai === 'xong').length,
      nhan_vien: list,
      tong_hop: th ? th.noi_dung : null,
      tong_hop_at: th ? th.created_at : null
    });
  }

  return json({ success: true, ke_hoach: result });
}
