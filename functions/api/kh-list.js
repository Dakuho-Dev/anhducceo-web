// GET /api/kh-list
// Trả về toàn bộ khách hàng (cần auth)

import { json, requireAuth, unauthorized } from '../_lib.js';

export async function onRequestGet({ request, env }) {
  if (!(await requireAuth(request, env))) return unauthorized();

  const { results } = await env.KH_DB.prepare(
    `SELECT id, ho_ten, email, dien_thoai, trang_thai, ghi_chu, nguon, created_at, updated_at
     FROM khach_hang
     ORDER BY created_at DESC
     LIMIT 1000`
  ).all();

  return json({ success: true, khach_hang: results || [] });
}
