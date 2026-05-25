// GET /api/cr-kh-list — danh sách khách/đơn cho pipeline
// Mọi người đều xem được toàn bộ (khai thác chéo). Lọc qua query params:
//   ?nhom=...  → chỉ đơn của 1 nhóm phụ trách
//   ?q=...     → tìm theo tên/email/SĐT/mã đơn
import { json } from '../_lib.js';
import { requireUser } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const { error } = await requireUser(request, env);
  if (error) return error;

  const url = new URL(request.url);
  const nhom = (url.searchParams.get('nhom') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();

  let sql = `SELECT k.id, k.ho_ten, k.email, k.dien_thoai, k.trang_thai, k.ghi_chu, k.nguon,
                    k.gia_tri, k.nguoi_phu_trach_id, k.nhom_phu_trach, k.shop, k.can_custom,
                    k.ma_don, k.quoc_gia, k.created_at, k.updated_at, k.last_activity_at,
                    nv.ho_ten AS nguoi_phu_trach_ten
               FROM khach_hang k
               LEFT JOIN nhan_vien nv ON nv.id = k.nguoi_phu_trach_id
              WHERE 1=1`;
  const binds = [];
  if (nhom) { sql += ` AND k.nhom_phu_trach = ?`; binds.push(nhom); }
  if (q) {
    sql += ` AND (k.ho_ten LIKE ? OR k.email LIKE ? OR k.dien_thoai LIKE ? OR k.ma_don LIKE ?)`;
    const like = '%' + q + '%';
    binds.push(like, like, like, like);
  }
  sql += ` ORDER BY k.updated_at DESC LIMIT 1000`;

  const { results } = await env.KH_DB.prepare(sql).bind(...binds).all();
  return json({ success: true, ds: results });
}
