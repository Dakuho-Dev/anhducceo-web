// GET /api/duyet-chi/kt-list?trang_thai=...
// Auth required. Trả danh sách đơn (mặc định 200 đơn gần nhất).

import { json, requireKtAuth, unauthorized } from '../../_lib-dc.js';

export async function onRequestGet({ request, env }) {
  const token = await requireKtAuth(request, env);
  if (!token) return unauthorized();

  const url = new URL(request.url);
  const trangThai = url.searchParams.get('trang_thai') || 'tat-ca';

  let sql = `SELECT id, ho_ten_nv, so_tien, nhom_chi, mo_ta, tra_cho_ai, link_hoa_don,
                    nguoi_xu_ly, trang_thai, ly_do_tu_choi, tao_luc, duyet_luc, chi_luc
             FROM de_nghi_chi`;
  const binds = [];

  if (trangThai !== 'tat-ca') {
    sql += ` WHERE trang_thai = ?`;
    binds.push(trangThai);
  }
  sql += ` ORDER BY tao_luc DESC LIMIT 200`;

  const { results } = await env.DC_DB.prepare(sql).bind(...binds).all();

  // Tổng kết
  const stats = await env.DC_DB.prepare(`
    SELECT
      COUNT(*) AS tong,
      SUM(CASE WHEN trang_thai = 'cho-duyet' THEN 1 ELSE 0 END) AS cho_duyet,
      SUM(CASE WHEN trang_thai = 'da-duyet' THEN 1 ELSE 0 END) AS da_duyet,
      SUM(CASE WHEN trang_thai = 'da-chi' THEN 1 ELSE 0 END) AS da_chi,
      SUM(CASE WHEN trang_thai = 'tu-choi' THEN 1 ELSE 0 END) AS tu_choi,
      SUM(CASE WHEN trang_thai IN ('da-duyet','da-chi') THEN so_tien ELSE 0 END) AS tong_da_duyet
    FROM de_nghi_chi
  `).first();

  return json({ success: true, items: results || [], stats });
}
