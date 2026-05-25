// POST /api/cr-forgot — quên mật khẩu: gửi link đặt lại nếu email tồn tại
// Luôn trả success để không lộ email nào có trong hệ thống.
import { json, getIp, rateLimit } from '../_lib.js';
import { createInviteToken, sendAuthEmail } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  if (!await rateLimit(env, ip, 'cr-forgot', 5, 300)) return json({ success: true });

  let body;
  try { body = await request.json(); } catch { return json({ success: true }); }

  const email = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
  const nv = await env.KH_DB.prepare(
    `SELECT id, ho_ten, email, trang_thai FROM nhan_vien WHERE email = ?`
  ).bind(email).first();

  if (nv && nv.trang_thai !== 'khoa') {
    const token = await createInviteToken(env, nv.id, 'reset', 48);
    const link = new URL(request.url).origin + '/crm/dat-mat-khau/?token=' + token;
    await sendAuthEmail(env, { to: nv.email, hoTen: nv.ho_ten, link, loai: 'reset' });
  }
  return json({ success: true });
}
