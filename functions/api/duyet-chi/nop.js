// POST /api/duyet-chi/nop
// NV nộp đơn xin chi → validate → save D1 → gửi Telegram CEO (≥ngưỡng) hoặc KT (<ngưỡng)
// → fire sự kiện ABS "nv-nop"

import { json, getIp, rateLimit, cleanText, htmlEscape, tgSendMessage, absLog, formatVnd, nhomLabel, NHOM_CHI } from '../../_lib-dc.js';

const MAX_SO_TIEN = 1_000_000_000;     // 1 tỷ — chống abuse
const MIN_SO_TIEN = 1_000;             // 1k VND tối thiểu

export async function onRequestPost({ request, env }) {
  // Rate limit: 10 đơn / giờ / IP (chống spam)
  const ip = getIp(request);
  const ok = await rateLimit(env, ip, 'dc-nop', 10, 3600);
  if (!ok) return json({ success: false, error: 'Quá nhiều đơn từ IP này. Thử lại sau 1 giờ.' }, 429);

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }

  // ─── Validate ───────────────────────────────────────────────────────────
  const ho_ten_nv = cleanText(body.ho_ten_nv, 100);
  const so_tien_raw = body.so_tien;
  const nhom_chi = cleanText(body.nhom_chi, 20);
  const mo_ta = cleanText(body.mo_ta, 500);
  const tra_cho_ai = cleanText(body.tra_cho_ai, 200);
  const link_hoa_don = cleanText(body.link_hoa_don, 500);

  if (!ho_ten_nv || ho_ten_nv.length < 2) return json({ success: false, error: 'Họ tên không hợp lệ' }, 400);

  const so_tien = parseInt(so_tien_raw, 10);
  if (!Number.isFinite(so_tien) || so_tien < MIN_SO_TIEN || so_tien > MAX_SO_TIEN) {
    return json({ success: false, error: `Số tiền phải từ ${formatVnd(MIN_SO_TIEN)} đến ${formatVnd(MAX_SO_TIEN)}` }, 400);
  }

  if (!NHOM_CHI[nhom_chi]) return json({ success: false, error: 'Nhóm chi không hợp lệ' }, 400);
  if (!mo_ta || mo_ta.length < 5) return json({ success: false, error: 'Mô tả quá ngắn (tối thiểu 5 ký tự)' }, 400);
  if (!tra_cho_ai || tra_cho_ai.length < 2) return json({ success: false, error: 'Cần ghi rõ trả cho ai / mua ở đâu' }, 400);

  // Validate link hóa đơn (optional, nhưng nếu có phải là URL https)
  if (link_hoa_don) {
    if (!/^https:\/\/[^\s]+$/i.test(link_hoa_don)) {
      return json({ success: false, error: 'Link hóa đơn phải là URL https://' }, 400);
    }
  }

  // ─── Quyết định ai xử lý theo ngưỡng ────────────────────────────────────
  const nguong = parseInt(env.NGUONG_TIEN || '5000000', 10);
  const nguoi_xu_ly = so_tien >= nguong ? 'sep' : 'ke-toan';
  const chat_id_dich = nguoi_xu_ly === 'sep' ? env.CEO_CHAT_ID : env.KT_CHAT_ID;

  // ─── Lưu D1 ─────────────────────────────────────────────────────────────
  const result = await env.DC_DB.prepare(`
    INSERT INTO de_nghi_chi (ho_ten_nv, so_tien, nhom_chi, mo_ta, tra_cho_ai, link_hoa_don, nguoi_xu_ly, telegram_chat_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(ho_ten_nv, so_tien, nhom_chi, mo_ta, tra_cho_ai, link_hoa_don || null, nguoi_xu_ly, chat_id_dich).run();

  const donId = result.meta?.last_row_id;
  if (!donId) return json({ success: false, error: 'Không tạo được đơn' }, 500);

  // ─── Sự kiện ABS: nv-nop ────────────────────────────────────────────────
  await absLog(env, 'nv-nop', { id: donId, so_tien, nhom_chi });

  // ─── Tin Telegram cho người xử lý (Sếp hoặc KT) ─────────────────────────
  const isLarge = nguoi_xu_ly === 'sep';
  const warningBadge = so_tien >= nguong
    ? `🔴 <b>KHOẢN LỚN — ${formatVnd(so_tien)}</b>\n`
    : `🟢 Khoản nhỏ — ${formatVnd(so_tien)}\n`;

  const tinText =
    `📥 <b>ĐƠN XIN CHI #${donId}</b>\n\n` +
    warningBadge +
    `\n👤 NV: <b>${htmlEscape(ho_ten_nv)}</b>\n` +
    `📂 ${htmlEscape(nhomLabel(nhom_chi))}\n` +
    `📝 ${htmlEscape(mo_ta)}\n` +
    `💳 Trả cho: ${htmlEscape(tra_cho_ai)}\n` +
    (link_hoa_don ? `🧾 <a href="${htmlEscape(link_hoa_don)}">Link hóa đơn</a>\n` : '') +
    `\n${isLarge
      ? '⚠️ <i>Khoản này ≥ ngưỡng — cần Sếp duyệt.</i>'
      : '<i>Khoản này dưới ngưỡng — Kế toán tự duyệt + chi.</i>'}`;

  const replyMarkup = {
    inline_keyboard: [[
      { text: '✅ Duyệt', callback_data: `dt:${donId}` },
      { text: '❌ Từ chối', callback_data: `tc:${donId}` }
    ]]
  };

  const tgRes = await tgSendMessage(env.TELEGRAM_TOKEN, chat_id_dich, tinText, replyMarkup);

  // Lưu message_id để edit sau khi xử lý
  if (tgRes?.ok && tgRes.result?.message_id) {
    await env.DC_DB.prepare(`UPDATE de_nghi_chi SET telegram_message_id = ? WHERE id = ?`)
      .bind(tgRes.result.message_id, donId).run();
  }

  return json({
    success: true,
    id: donId,
    nguoi_xu_ly,
    message: nguoi_xu_ly === 'sep'
      ? 'Đã gửi đến Sếp duyệt. Bạn sẽ nhận thông báo khi có kết quả.'
      : 'Đã gửi đến Kế toán xử lý. Bạn sẽ nhận thông báo khi có kết quả.'
  });
}
