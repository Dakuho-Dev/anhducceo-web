// GET  /api/kh-hoat-dong?id=<khach_hang_id>  → list timeline
// POST /api/kh-hoat-dong                      → add 1 activity
// (cần auth cho cả 2)

import { json, requireAuth, unauthorized, cleanText } from '../_lib.js';

const VALID_LOAI = ['Gọi', 'Gặp', 'Email', 'Báo giá', 'Khác'];

export async function onRequestGet({ request, env }) {
  if (!(await requireAuth(request, env))) return unauthorized();

  const url = new URL(request.url);
  const id = parseInt(url.searchParams.get('id') || '0', 10);
  if (!Number.isInteger(id) || id <= 0) {
    return json({ success: false, error: 'ID không hợp lệ' }, 400);
  }

  const { results } = await env.KH_DB.prepare(
    `SELECT id, loai, noi_dung, created_at
     FROM hoat_dong
     WHERE khach_hang_id = ?
     ORDER BY created_at DESC
     LIMIT 100`
  ).bind(id).all();

  return json({ success: true, hoat_dong: results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!(await requireAuth(request, env))) return unauthorized();

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const khach_hang_id = parseInt(body.khach_hang_id, 10);
  const loai = typeof body.loai === 'string' ? body.loai : '';
  const noi_dung = cleanText(body.noi_dung, 500);

  if (!Number.isInteger(khach_hang_id) || khach_hang_id <= 0) {
    return json({ success: false, error: 'ID không hợp lệ' }, 400);
  }
  if (!VALID_LOAI.includes(loai)) {
    return json({ success: false, error: 'Loại hoạt động không hợp lệ' }, 400);
  }
  if (noi_dung.length < 1) {
    return json({ success: false, error: 'Vui lòng nhập nội dung' }, 400);
  }

  // Kiểm tra khách hàng tồn tại
  const kh = await env.KH_DB.prepare(`SELECT id FROM khach_hang WHERE id = ?`).bind(khach_hang_id).first();
  if (!kh) return json({ success: false, error: 'Khách hàng không tồn tại' }, 404);

  await env.KH_DB.prepare(
    `INSERT INTO hoat_dong (khach_hang_id, loai, noi_dung) VALUES (?, ?, ?)`
  ).bind(khach_hang_id, loai, noi_dung).run();

  // Bump updated_at của khách hàng
  await env.KH_DB.prepare(
    `UPDATE khach_hang SET updated_at = datetime('now') WHERE id = ?`
  ).bind(khach_hang_id).run();

  return json({ success: true });
}
