// GET /api/cr-nv-options — danh sách nhân viên đang hoạt động (để gán phụ trách)
// Mọi người đăng nhập đều gọi được (cần để chọn người phụ trách khi tạo/sửa đơn).
import { json } from '../_lib.js';
import { requireUser, NHOM_LIST, STAGE_LIST } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const { error } = await requireUser(request, env);
  if (error) return error;

  const { results } = await env.KH_DB.prepare(
    `SELECT id, ho_ten, nhom FROM nhan_vien WHERE trang_thai = 'hoat_dong' ORDER BY ho_ten`
  ).all();
  return json({ success: true, nhan_vien: results, nhom_list: NHOM_LIST, stage_list: STAGE_LIST });
}
