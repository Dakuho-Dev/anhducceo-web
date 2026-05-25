// GET /api/cr-me — thông tin người đang đăng nhập (cho các trang biết hiển thị gì)
import { json } from '../_lib.js';
import { getUser } from '../_lib-cr.js';

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ success: false }, 401);
  return json({ success: true, user });
}
