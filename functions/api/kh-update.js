// POST /api/kh-update
// Update trang_thai và/hoặc ghi_chu cho 1 khách (cần auth)

import { json, requireAuth, unauthorized, cleanText } from '../_lib.js';

const VALID_STATUS = ['Mới', 'Đã gọi', 'Đang đàm phán', 'Ký hợp đồng', 'Mất'];

export async function onRequestPost({ request, env }) {
  if (!(await requireAuth(request, env))) return unauthorized();

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return json({ success: false, error: 'ID không hợp lệ' }, 400);
  }

  const sets = [];
  const args = [];

  if (typeof body.trang_thai === 'string') {
    if (!VALID_STATUS.includes(body.trang_thai)) {
      return json({ success: false, error: 'Trạng thái không hợp lệ' }, 400);
    }
    sets.push('trang_thai = ?');
    args.push(body.trang_thai);
  }

  if (typeof body.ghi_chu === 'string') {
    sets.push('ghi_chu = ?');
    args.push(cleanText(body.ghi_chu, 1000));
  }

  if (sets.length === 0) {
    return json({ success: false, error: 'Không có gì để cập nhật' }, 400);
  }

  sets.push(`updated_at = datetime('now')`);
  args.push(id);

  await env.KH_DB.prepare(
    `UPDATE khach_hang SET ${sets.join(', ')} WHERE id = ?`
  ).bind(...args).run();

  return json({ success: true });
}
