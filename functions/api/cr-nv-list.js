// GET /api/cr-nv-list — danh sách nhân viên (chỉ admin)
import { json } from '../_lib.js';
import { requireAdmin } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;

  const { results } = await env.KH_DB.prepare(
    `SELECT id, ho_ten, email, nhom, vai_tro, la_quan_ly, trang_thai, created_at
       FROM nhan_vien ORDER BY created_at DESC`
  ).all();
  return json({ success: true, ds: results });
}
