// GET /api/cr-setting — đọc cài đặt (mọi người); POST — đổi cài đặt (chỉ admin)
import { json } from '../_lib.js';
import { requireUser, requireAdmin, getSetting, setSetting } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const { error } = await requireUser(request, env);
  if (error) return error;
  return json({ success: true, mail_auto: (await getSetting(env, 'mail_auto', '1')) });
}

export async function onRequestPost({ request, env }) {
  const { error } = await requireAdmin(request, env);
  if (error) return error;
  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }
  if (body.mail_auto !== undefined) {
    await setSetting(env, 'mail_auto', body.mail_auto ? '1' : '0');
  }
  return json({ success: true });
}
