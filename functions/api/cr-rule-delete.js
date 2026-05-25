// POST /api/cr-rule-delete — xóa luật chia đơn (chỉ admin)
import { json } from '../_lib.js';
import { requireAdmin } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  if (!id) return json({ success: false, error: 'Thiếu id' }, 400);
  await env.KH_DB.prepare(`DELETE FROM phan_cong_rule WHERE id = ?`).bind(id).run();
  return json({ success: true });
}
