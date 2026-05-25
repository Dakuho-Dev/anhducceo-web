// GET /api/cr-rule-list — danh sách luật chia đơn (chỉ admin)
import { json } from '../_lib.js';
import { requireAdmin, RULE_FIELDS, RULE_OPS, NHOM_LIST } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;

  const { results } = await env.KH_DB.prepare(
    `SELECT r.*, nv.ho_ten AS gan_nguoi_ten
       FROM phan_cong_rule r LEFT JOIN nhan_vien nv ON nv.id = r.gan_nguoi_id
      ORDER BY r.thu_tu ASC, r.id ASC`
  ).all();
  const { results: nv } = await env.KH_DB.prepare(
    `SELECT id, ho_ten, nhom FROM nhan_vien WHERE trang_thai = 'hoat_dong' ORDER BY ho_ten`
  ).all();
  return json({ success: true, ds: results, fields: RULE_FIELDS, ops: RULE_OPS, nhom_list: NHOM_LIST, nhan_vien: nv });
}
