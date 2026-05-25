// POST /api/gy-tao — (admin) tạo kế hoạch + sinh link riêng + gửi email mời từng nhân viên.
import {
  json, requireGyAuth, unauthorized, randomToken,
  cleanText, isValidEmail, htmlEscape
} from '../_lib-gy.js';

const SITE = 'https://anhducceo.com';
const FROM_EMAIL = 'gopy@anhducceo.com';

export async function onRequestPost({ request, env }) {
  const auth = await requireGyAuth(request, env);
  if (!auth) return unauthorized();

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const tieu_de = cleanText(body.tieu_de, 200);
  const noi_dung = cleanText(body.noi_dung, 8000);
  const muc_tieu = cleanText(body.muc_tieu, 2000);
  const ds = Array.isArray(body.nhan_vien) ? body.nhan_vien : [];

  if (!tieu_de || !noi_dung || !muc_tieu) {
    return json({ success: false, error: 'Thiếu tiêu đề, nội dung kế hoạch hoặc mục tiêu phỏng vấn.' }, 400);
  }
  if (ds.length < 1 || ds.length > 30) {
    return json({ success: false, error: 'Danh sách nhân viên phải từ 1 đến 30 người.' }, 400);
  }

  // Làm sạch + kiểm tra danh sách nhân viên trước khi ghi gì
  const nv = [];
  for (const item of ds) {
    const ten = cleanText(item.ten, 100);
    const email = cleanText(item.email, 100);
    const vai_tro = cleanText(item.vai_tro, 100);
    if (!ten || !isValidEmail(email)) {
      return json({ success: false, error: `Nhân viên "${ten || email}" thiếu tên hoặc email không hợp lệ.` }, 400);
    }
    nv.push({ ten, email, vai_tro });
  }

  // Tạo kế hoạch
  const kh = await env.GY_DB.prepare(
    `INSERT INTO ke_hoach (tieu_de, noi_dung, muc_tieu) VALUES (?, ?, ?)`
  ).bind(tieu_de, noi_dung, muc_tieu).run();
  const ke_hoach_id = kh.meta?.last_row_id;

  // Tạo lời mời + gửi email
  const ketQua = [];
  for (const p of nv) {
    const token = randomToken(24);
    await env.GY_DB.prepare(
      `INSERT INTO loi_moi (ke_hoach_id, ten, email, vai_tro, token) VALUES (?, ?, ?, ?, ?)`
    ).bind(ke_hoach_id, p.ten, p.email, p.vai_tro, token).run();

    const link = `${SITE}/gop-y/chat?token=${token}`;
    let sent = false;
    try {
      sent = await sendInviteEmail(env.RESEND_API_KEY, p, tieu_de, link, env.CEO_NAME || 'CEO');
    } catch (e) {
      console.error('Resend lỗi:', e.message);
    }
    ketQua.push({ ten: p.ten, email: p.email, sent });
  }

  return json({ success: true, ke_hoach_id, ketQua });
}

async function sendInviteEmail(resendKey, nv, tieuDe, link, ceoName) {
  if (!resendKey) return false;

  // Kiểu thư cá nhân (transactional) — ít markup marketing để Gmail xếp vào hộp thư Chính.
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#ffffff">
<div style="max-width:520px;margin:0 auto;padding:24px 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#1f2937">
  <p>Chào ${htmlEscape(nv.ten)},</p>
  <p>Công ty đang xây dựng kế hoạch <strong>${htmlEscape(tieuDe)}</strong>, và mình thật sự muốn nghe góc nhìn thẳng thắn của bạn trước khi chốt.</p>
  <p>Thay vì ngồi họp dài, bạn chỉ cần dành vài phút trò chuyện riêng với trợ lý của công ty qua đường link bên dưới. Đây là cuộc trao đổi riêng tư — bạn cứ thoải mái nói thật, ý kiến sẽ được tổng hợp để kế hoạch tốt hơn.</p>
  <p><a href="${link}" style="color:#0b57d0">Mở cuộc trò chuyện của bạn</a></p>
  <p style="font-size:13px;color:#6b7280">Nếu link trên không bấm được, bạn copy địa chỉ này vào trình duyệt:<br>${link}</p>
  <p>Cảm ơn bạn nhiều,<br>${htmlEscape(ceoName)}</p>
  <p style="font-size:12px;color:#9ca3af">Link này là riêng của bạn, vui lòng không chia sẻ cho người khác.</p>
</div>
</body></html>`;

  const text = `Chào ${nv.ten},

Công ty đang xây dựng kế hoạch "${tieuDe}", và mình thật sự muốn nghe góc nhìn thẳng thắn của bạn trước khi chốt.

Thay vì ngồi họp dài, bạn chỉ cần dành vài phút trò chuyện riêng với trợ lý của công ty qua đường link bên dưới. Đây là cuộc trao đổi riêng tư — bạn cứ thoải mái nói thật.

Mở cuộc trò chuyện của bạn:
${link}

Cảm ơn bạn nhiều,
${ceoName}

(Link này là riêng của bạn, vui lòng không chia sẻ.)`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${ceoName} <${FROM_EMAIL}>`,
      to: [nv.email],
      reply_to: 'gopy@anhducceo.com',
      subject: `${ceoName} muốn nghe ý kiến của bạn về ${tieuDe}`,
      html,
      text
    })
  });
  return res.ok;
}
