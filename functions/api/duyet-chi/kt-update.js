// POST /api/duyet-chi/kt-update — kế toán đánh dấu đơn "đã chi" từ dashboard
// Body: { id: 42, action: "dachi" }
// Chỉ cho phép đánh dấu đơn đang ở trạng thái da-duyet.

import { json, requireKtAuth, unauthorized, tgEditMessage, tgSendMessage, htmlEscape, formatVnd, nhomLabel } from '../../_lib-dc.js';

export async function onRequestPost({ request, env }) {
  const token = await requireKtAuth(request, env);
  if (!token) return unauthorized();

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  const id = parseInt(body.id, 10);
  const action = body.action;
  if (!Number.isFinite(id) || !['dachi'].includes(action)) {
    return json({ success: false, error: 'Yêu cầu không hợp lệ' }, 400);
  }

  const don = await env.DC_DB.prepare(`SELECT * FROM de_nghi_chi WHERE id = ?`).bind(id).first();
  if (!don) return json({ success: false, error: 'Không tìm thấy đơn' }, 404);

  if (don.trang_thai !== 'da-duyet') {
    return json({ success: false, error: `Đơn không ở trạng thái 'đã duyệt' (hiện: ${don.trang_thai})` }, 409);
  }

  await env.DC_DB.prepare(`
    UPDATE de_nghi_chi SET trang_thai = 'da-chi', chi_luc = datetime('now') WHERE id = ?
  `).bind(id).run();

  // Edit Telegram message (nếu còn message_id)
  if (don.telegram_message_id && don.telegram_chat_id) {
    const text =
      `📥 <b>ĐƠN XIN CHI #${don.id}</b>\n\n` +
      `💰 <b>${formatVnd(don.so_tien)}</b>\n` +
      `👤 NV: <b>${htmlEscape(don.ho_ten_nv)}</b>\n` +
      `📂 ${htmlEscape(nhomLabel(don.nhom_chi))}\n` +
      `📝 ${htmlEscape(don.mo_ta)}\n` +
      `💳 Trả cho: ${htmlEscape(don.tra_cho_ai)}\n` +
      (don.link_hoa_don ? `🧾 <a href="${htmlEscape(don.link_hoa_don)}">Link hóa đơn</a>\n` : '') +
      `\n💸 <b>Đã chi tiền</b> (đánh dấu từ dashboard kế toán) lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`;
    try {
      await tgEditMessage(env.TELEGRAM_TOKEN, don.telegram_chat_id, don.telegram_message_id, text, null);
    } catch (e) {
      console.error('Edit Telegram failed:', e.message);
    }
  }

  // Báo NV kết quả cuối (Mức A: 1 tin cuối) — chỉ khi đơn nộp qua /chi
  if (don.telegram_id_nv) {
    try {
      await tgSendMessage(env.TELEGRAM_TOKEN, don.telegram_id_nv,
        `💸 <b>Đơn #${don.id} đã được chi</b>\n\n` +
        `💰 ${formatVnd(don.so_tien)}\n` +
        `📝 ${htmlEscape(don.mo_ta)}\n\n` +
        `<i>Tiền đã được chuyển. Vui lòng kiểm tra tài khoản.</i>`
      );
    } catch (e) {
      console.error('Notify NV failed:', e.message);
    }
  }

  return json({ success: true });
}
