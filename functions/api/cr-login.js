// POST /api/cr-login — đăng nhập CRM bằng email + mật khẩu cá nhân
import { json, getIp, rateLimit, buildSessionCookie, SESSION_HOURS } from '../_lib.js';
import { verifyPassword, createUserSession } from '../_lib-cr.js';

export async function onRequestPost({ request, env }) {
  const ip = getIp(request);
  if (!await rateLimit(env, ip, 'cr-login', 5, 60)) {
    return json({ success: false, error: 'Quá nhiều lần thử. Vui lòng chờ 1 phút.' }, 429);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const email = (typeof body.email === 'string' ? body.email : '').trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  const nv = await env.KH_DB.prepare(
    `SELECT id, mat_khau_hash, mat_khau_salt, vai_tro, trang_thai FROM nhan_vien WHERE email = ?`
  ).bind(email).first();

  const ok = nv ? await verifyPassword(password, nv.mat_khau_salt, nv.mat_khau_hash) : false;
  if (!nv || !ok) {
    if (nv && nv.trang_thai === 'cho_kich_hoat') {
      return json({ success: false, error: 'Tài khoản chưa kích hoạt. Hãy bấm link trong mail mời để đặt mật khẩu.' }, 403);
    }
    return json({ success: false, error: 'Sai email hoặc mật khẩu' }, 401);
  }
  if (nv.trang_thai === 'khoa') {
    return json({ success: false, error: 'Tài khoản đã bị khóa. Liên hệ Sếp.' }, 403);
  }

  const token = await createUserSession(env, nv.id, SESSION_HOURS);
  return json({ success: true, vai_tro: nv.vai_tro }, 200, {
    'Set-Cookie': buildSessionCookie(token, SESSION_HOURS)
  });
}
