// POST /api/duyet-chi/webhook — endpoint Telegram gọi khi có update
// BẮT BUỘC verify X-Telegram-Bot-Api-Secret-Token ĐẦU TIÊN (kiến trúc Bài 14)

import { json, htmlEscape, tgSendMessage, tgEditMessage, tgAnswerCallback, absLog, formatVnd, nhomLabel, lyDoLabel, timingSafeEqual, LY_DO_TU_CHOI } from '../../_lib-dc.js';

// Mapping ngắn → slug đầy đủ (callback_data limit 64 bytes)
const LY_DO_MAP = {
  'hns': 'het-ngan-sach',
  'tti': 'thieu-thong-tin',
  'cct': 'chua-can-thiet',
  'kgd': 'khac-goi-dien'
};

export async function onRequestPost({ request, env }) {
  // ─── 1. Verify Telegram secret token (BẮT BUỘC ĐẦU TIÊN) ─────────────────
  const sentSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
  if (!env.TELEGRAM_WEBHOOK_SECRET || !timingSafeEqual(sentSecret, env.TELEGRAM_WEBHOOK_SECRET)) {
    return new Response('Unauthorized', { status: 401 });
  }

  let update;
  try { update = await request.json(); }
  catch { return json({ ok: true }); }

  // ─── 2. Xử lý message text (/start, /id, /help) ─────────────────────────
  if (update.message) {
    const text = (update.message.text || '').trim();
    const fromId = String(update.message.from.id);
    const fromName = update.message.from.first_name || update.message.from.username || 'Người dùng';
    const isSep = fromId === String(env.CEO_CHAT_ID || '');
    const cong_ty = htmlEscape(env.CONG_TY || 'DAKUHO');

    if (text === '/start' || text === '/help') {
      if (isSep) {
        // Sếp bấm — chào ngắn
        await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
          `🤖 <b>Bot Duyệt Chi ${cong_ty}</b>\n\n` +
          `Chào Sếp ${htmlEscape(env.CEO_NAME || '')}. Bot đã sẵn sàng.\n\n` +
          `📋 Form NV nộp đơn: <code>anhducceo.com/duyet-chi/</code>\n` +
          `🔐 Dashboard KT: <code>anhducceo.com/duyet-chi/login/</code>`
        );
      } else {
        // Người mới — chào họ + báo Sếp về ID
        await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
          `👋 <b>Chào ${htmlEscape(fromName)}!</b>\n\n` +
          `Bạn đã kết nối với bot Duyệt Chi của <b>${cong_ty}</b>.\n\n` +
          `🆔 Telegram ID của bạn: <code>${fromId}</code>\n\n` +
          `Sếp đã được thông báo về việc bạn vừa bấm /start. ` +
          `Khi Sếp cấp quyền, bạn sẽ nhận tin báo đơn xin chi (nếu là kế toán) hoặc có thể nộp đơn.`
        );
        // Báo Sếp
        if (env.CEO_CHAT_ID) {
          await tgSendMessage(env.TELEGRAM_TOKEN, env.CEO_CHAT_ID,
            `👋 <b>NGƯỜI MỚI BẤM /start</b>\n\n` +
            `Tên: <b>${htmlEscape(fromName)}</b>\n` +
            `🆔 Telegram ID: <code>${fromId}</code>\n\n` +
            `<i>Nếu đây là kế toán DAKUHO, Sếp paste ID <code>${fromId}</code> cho Claude để cập nhật quyền KT.</i>`
          );
        }
      }
    } else if (text === '/id') {
      // Lệnh nhanh — ai cũng tự lấy được ID của mình
      await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
        `🆔 Telegram ID của bạn: <code>${fromId}</code>\n\n` +
        `Tên: <b>${htmlEscape(fromName)}</b>\n\n` +
        `<i>Copy ID này gửi Sếp khi được yêu cầu.</i>`
      );
    } else if (text === '/chi') {
      await tgSendMessage(env.TELEGRAM_TOKEN, fromId, buildChiUsage());
    } else if (text.startsWith('/chi ')) {
      await handleChiCommand(env, fromId, fromName, text);
    }
    return json({ ok: true });
  }

  // ─── 3. Xử lý callback_query (Sếp/KT bấm nút inline) ────────────────────
  const cb = update.callback_query;
  if (!cb) return json({ ok: true });

  const data = cb.data || '';
  const fromChatId = String(cb.from.id);
  const msgChatId = cb.message?.chat?.id;
  const msgId = cb.message?.message_id;

  // Parse callback_data: "action:id" hoặc "action:id:extra"
  const [action, idStr, extra] = data.split(':');
  const donId = parseInt(idStr, 10);
  if (!Number.isFinite(donId)) {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Dữ liệu lỗi');
    return json({ ok: true });
  }

  // Lấy đơn từ D1
  const don = await env.DC_DB.prepare(`SELECT * FROM de_nghi_chi WHERE id = ?`).bind(donId).first();
  if (!don) {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Không tìm thấy đơn');
    return json({ ok: true });
  }

  try {
    if (action === 'dt') {
      await handleDuyet(env, cb, don);
    } else if (action === 'tc') {
      await handleTuChoiMenu(env, cb, don);
    } else if (action === 'ld') {
      await handleLyDo(env, cb, don, extra);
    } else if (action === 'dachi') {
      await handleDaChi(env, cb, don);
    } else if (action === 'huy') {
      // Hủy menu từ chối → quay lại trạng thái đang chờ
      await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Đã hủy');
      // Khôi phục nút ban đầu
      const replyMarkup = {
        inline_keyboard: [[
          { text: '✅ Duyệt', callback_data: `dt:${donId}` },
          { text: '❌ Từ chối', callback_data: `tc:${donId}` }
        ]]
      };
      await tgEditMessage(env.TELEGRAM_TOKEN, msgChatId, msgId, buildDonText(don, '⏳ <i>Đang chờ xử lý.</i>'), replyMarkup);
    } else {
      await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Hành động không hợp lệ');
    }
  } catch (e) {
    console.error('webhook error:', e);
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Lỗi hệ thống');
  }

  return json({ ok: true });
}

// ─── /chi command — NV chat trực tiếp với bot để xin chi ───────────────────
function buildChiUsage() {
  return `📝 <b>Cú pháp gửi đơn xin chi qua bot:</b>\n\n` +
    `<code>/chi &lt;mô tả&gt; &lt;số tiền&gt;</code>\n\n` +
    `<b>Ví dụ:</b>\n` +
    `<code>/chi Nạp Etsy Ads shop DakuhoArt 3000000</code>\n` +
    `<code>/chi Gia hạn Canva pro 199000</code>\n` +
    `<code>/chi Mua mockup pack Halloween 500000</code>\n` +
    `<code>/chi Order sample áo cotton 350000</code>\n\n` +
    `<i>📌 Số tiền là số nguyên VND (ví dụ 3000000 hoặc 3.000.000).\n` +
    `Bot sẽ tự đoán nhóm chi từ nội dung.\n` +
    `Đơn ≥ 5 triệu → Sếp duyệt. Đơn nhỏ hơn → Kế toán tự xử.</i>`;
}

// Đoán nhóm chi từ mô tả (best-effort, có thể sai → Sếp/KT vẫn duyệt được)
function guessNhom(moTa) {
  const s = moTa.toLowerCase();
  if (/sample|mẫu\s*thử|order\s*thử|test\s*mẫu|mua\s*mẫu/u.test(s)) return 'sample';
  if (/\bads?\b|quảng\s*cáo|\bqc\b|fb\s*ads|facebook|etsy\s*ads|google\s*ads|pinterest|tiktok|youtube\s*ads|nạp\s*ads/u.test(s)) return 'quang-cao';
  if (/canva|photoshop|figma|adobe|plugin|subscription|\bsub\b|gia\s*hạn|phần\s*mềm|mockup|font|placeit|template|premium|license/u.test(s)) return 'phan-mem';
  return 'van-hanh';
}

async function handleChiCommand(env, fromId, fromName, text) {
  // Chỉ người được cấp quyền mới gửi đơn qua /chi (CEO, KT, hoặc whitelist NV_CHAT_IDS).
  // Người lạ → từ chối lịch sự, chỉ sang form web public.
  const allowed = new Set([
    String(env.CEO_CHAT_ID || ''),
    String(env.KT_CHAT_ID || ''),
    ...String(env.NV_CHAT_IDS || '').split(',').map(s => s.trim()).filter(Boolean)
  ]);
  if (!allowed.has(String(fromId))) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
      `🔒 <b>Bạn chưa được cấp quyền gửi đơn xin chi qua bot.</b>\n\n` +
      `Vui lòng dùng form: <code>anhducceo.com/duyet-chi/</code>\n\n` +
      `Hoặc gửi Sếp Telegram ID của bạn (<code>${fromId}</code>) để được cấp quyền.`);
    return;
  }

  // Parse: token cuối cùng là số tiền, còn lại là mô tả
  const parts = text.slice(5).trim().split(/\s+/);  // sau "/chi "
  if (parts.length < 2) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId, `❌ <b>Thiếu thông tin.</b>\n\n${buildChiUsage()}`);
    return;
  }
  const last = parts.pop();
  const soTienStr = last.replace(/[,.\s]/g, '');
  const soTien = parseInt(soTienStr, 10);
  const moTa = parts.join(' ').trim();

  // Validate
  if (!Number.isFinite(soTien) || soTien < 1000 || soTien > 1_000_000_000) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
      `❌ <b>Số tiền không hợp lệ.</b> Phải là số nguyên từ 1.000 đến 1.000.000.000 đ.\n\n${buildChiUsage()}`);
    return;
  }
  if (moTa.length < 3) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
      `❌ <b>Mô tả quá ngắn.</b> Cần ít nhất 3 ký tự.\n\n${buildChiUsage()}`);
    return;
  }
  if (moTa.length > 500) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
      `❌ <b>Mô tả quá dài.</b> Tối đa 500 ký tự.`);
    return;
  }

  const nhom = guessNhom(moTa);
  const nguong = parseInt(env.NGUONG_TIEN || '5000000', 10);
  const nguoiXuLy = soTien >= nguong ? 'sep' : 'ke-toan';
  const chatIdDich = nguoiXuLy === 'sep' ? env.CEO_CHAT_ID : env.KT_CHAT_ID;

  // Insert vào D1 (kèm telegram_id_nv để báo NV kết quả cuối)
  const result = await env.DC_DB.prepare(`
    INSERT INTO de_nghi_chi (ho_ten_nv, so_tien, nhom_chi, mo_ta, tra_cho_ai, link_hoa_don, nguoi_xu_ly, telegram_chat_id, telegram_id_nv)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(fromName, soTien, nhom, moTa, '(Khai qua /chi — bổ sung sau nếu cần)', null, nguoiXuLy, chatIdDich, fromId).run();

  const donId = result.meta?.last_row_id;
  if (!donId) {
    await tgSendMessage(env.TELEGRAM_TOKEN, fromId, `❌ Không tạo được đơn. Thử lại sau.`);
    return;
  }

  // Fire ABS event (nếu MA_BAI_ABS đã được set lại sau bài thi — hiện tại không có)
  await absLog(env, 'nv-nop', { id: donId, so_tien: soTien, nhom_chi: nhom, via: '/chi' });

  // Tin Telegram cho Sếp/KT
  const isLarge = nguoiXuLy === 'sep';
  const warningBadge = soTien >= nguong
    ? `🔴 <b>KHOẢN LỚN — ${formatVnd(soTien)}</b>\n`
    : `🟢 Khoản nhỏ — ${formatVnd(soTien)}\n`;

  const tinText =
    `📥 <b>ĐƠN XIN CHI #${donId}</b> <i>(qua /chi)</i>\n\n` +
    warningBadge +
    `\n👤 NV: <b>${htmlEscape(fromName)}</b> (Telegram)\n` +
    `📂 ${htmlEscape(nhomLabel(nhom))} <i>(bot đoán)</i>\n` +
    `📝 ${htmlEscape(moTa)}\n` +
    `\n${isLarge
      ? '⚠️ <i>Khoản này ≥ ngưỡng — cần Sếp duyệt.</i>'
      : '<i>Khoản này dưới ngưỡng — Kế toán tự duyệt + chi.</i>'}`;

  const replyMarkup = {
    inline_keyboard: [[
      { text: '✅ Duyệt', callback_data: `dt:${donId}` },
      { text: '❌ Từ chối', callback_data: `tc:${donId}` }
    ]]
  };

  const tgRes = await tgSendMessage(env.TELEGRAM_TOKEN, chatIdDich, tinText, replyMarkup);
  if (tgRes?.ok && tgRes.result?.message_id) {
    await env.DC_DB.prepare(`UPDATE de_nghi_chi SET telegram_message_id = ? WHERE id = ?`)
      .bind(tgRes.result.message_id, donId).run();
  }

  // Reply NV xác nhận
  await tgSendMessage(env.TELEGRAM_TOKEN, fromId,
    `✅ <b>Đã gửi đơn #${donId}</b>\n\n` +
    `💰 ${formatVnd(soTien)}\n` +
    `📂 Nhóm: ${htmlEscape(nhomLabel(nhom))} <i>(bot đoán)</i>\n` +
    `📝 ${htmlEscape(moTa)}\n\n` +
    `${isLarge ? '👔 <b>Sếp</b>' : '📋 <b>Kế toán</b>'} sẽ duyệt — bạn sẽ nhận tin khi có kết quả cuối.`
  );
}

// ─── Build text mô tả đơn (dùng cho mọi state) ─────────────────────────────
function buildDonText(don, footerNote) {
  const tien = formatVnd(don.so_tien);
  return `📥 <b>ĐƠN XIN CHI #${don.id}</b>\n\n` +
    `💰 <b>${tien}</b>\n` +
    `👤 NV: <b>${htmlEscape(don.ho_ten_nv)}</b>\n` +
    `📂 ${htmlEscape(nhomLabel(don.nhom_chi))}\n` +
    `📝 ${htmlEscape(don.mo_ta)}\n` +
    `💳 Trả cho: ${htmlEscape(don.tra_cho_ai)}\n` +
    (don.link_hoa_don ? `🧾 <a href="${htmlEscape(don.link_hoa_don)}">Link hóa đơn</a>\n` : '') +
    `\n${footerNote || ''}`;
}

// ─── ✅ Handle Duyệt ───────────────────────────────────────────────────────
async function handleDuyet(env, cb, don) {
  const msgChatId = cb.message.chat.id;
  const msgId = cb.message.message_id;
  const fromChatId = String(cb.from.id);

  if (don.trang_thai !== 'cho-duyet') {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, `Đơn đã được xử lý: ${don.trang_thai}`);
    return;
  }

  // Update D1 → da-duyet
  await env.DC_DB.prepare(`
    UPDATE de_nghi_chi SET trang_thai = 'da-duyet', duyet_luc = datetime('now') WHERE id = ?
  `).bind(don.id).run();

  // Edit message với footer + nút "Đã chi"
  const footer = `✅ <b>Đã duyệt</b> lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.\n` +
    (don.nguoi_xu_ly === 'sep'
      ? 'Sếp vui lòng tự chuyển khoản, bấm <b>Đã chi</b> khi xong.'
      : 'Kế toán vui lòng chi từ quỹ, bấm <b>Đã chi</b> khi xong.');

  const replyMarkup = {
    inline_keyboard: [[
      { text: '💸 Đã chi tiền', callback_data: `dachi:${don.id}` }
    ]]
  };

  await tgEditMessage(env.TELEGRAM_TOKEN, msgChatId, msgId, buildDonText(don, footer), replyMarkup);
  await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, '✅ Đã duyệt');

  // ─── Sự kiện ABS: ceo-duyet (CHỈ khi CEO bấm Duyệt, không khi KT bấm) ───
  if (fromChatId === String(env.CEO_CHAT_ID)) {
    await absLog(env, 'ceo-duyet', { id: don.id, so_tien: don.so_tien });

    // Gửi tin báo KT (để ghi sổ) — chỉ khi CEO duyệt
    const tinKT =
      `📋 <b>SẾP ĐÃ DUYỆT — ĐƠN #${don.id}</b>\n\n` +
      `💰 ${formatVnd(don.so_tien)}\n` +
      `👤 NV: ${htmlEscape(don.ho_ten_nv)}\n` +
      `📂 ${htmlEscape(nhomLabel(don.nhom_chi))}\n` +
      `📝 ${htmlEscape(don.mo_ta)}\n` +
      `💳 Trả cho: ${htmlEscape(don.tra_cho_ai)}\n\n` +
      `<i>Sếp sẽ tự chuyển khoản. Vui lòng ghi sổ.</i>`;

    await tgSendMessage(env.TELEGRAM_TOKEN, env.KT_CHAT_ID, tinKT);

    // ─── Sự kiện ABS: kt-nhan-tin ─────────────────────────────────────────
    await absLog(env, 'kt-nhan-tin', { id: don.id });
  }
}

// ─── ❌ Handle Từ chối (hiện menu 4 lý do) ─────────────────────────────────
async function handleTuChoiMenu(env, cb, don) {
  const msgChatId = cb.message.chat.id;
  const msgId = cb.message.message_id;

  if (don.trang_thai !== 'cho-duyet') {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, `Đơn đã được xử lý: ${don.trang_thai}`);
    return;
  }

  const replyMarkup = {
    inline_keyboard: [
      [{ text: '💸 Hết ngân sách tháng này', callback_data: `ld:${don.id}:hns` }],
      [{ text: '📋 Thiếu thông tin / báo giá', callback_data: `ld:${don.id}:tti` }],
      [{ text: '⏸ Chưa cần thiết — hoãn lại', callback_data: `ld:${don.id}:cct` }],
      [{ text: '📞 Khác — gọi điện trao đổi', callback_data: `ld:${don.id}:kgd` }],
      [{ text: '↩️ Quay lại', callback_data: `huy:${don.id}` }]
    ]
  };

  await tgEditMessage(env.TELEGRAM_TOKEN, msgChatId, msgId,
    buildDonText(don, '❓ <b>Chọn lý do từ chối:</b>'),
    replyMarkup);
  await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Chọn lý do');
}

// ─── Handle Lý do từ chối ──────────────────────────────────────────────────
async function handleLyDo(env, cb, don, extra) {
  const msgChatId = cb.message.chat.id;
  const msgId = cb.message.message_id;

  const lyDoSlug = LY_DO_MAP[extra];
  if (!lyDoSlug || !LY_DO_TU_CHOI[lyDoSlug]) {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, 'Lý do không hợp lệ');
    return;
  }

  if (don.trang_thai !== 'cho-duyet') {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, `Đơn đã được xử lý: ${don.trang_thai}`);
    return;
  }

  await env.DC_DB.prepare(`
    UPDATE de_nghi_chi SET trang_thai = 'tu-choi', ly_do_tu_choi = ?, duyet_luc = datetime('now') WHERE id = ?
  `).bind(lyDoSlug, don.id).run();

  const footer = `❌ <b>Đã từ chối</b> lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.\n` +
    `Lý do: <b>${htmlEscape(lyDoLabel(lyDoSlug))}</b>`;

  await tgEditMessage(env.TELEGRAM_TOKEN, msgChatId, msgId, buildDonText(don, footer), null);
  await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, '❌ Đã từ chối');

  // Báo NV kết quả cuối (Mức A: 1 tin cuối) — chỉ khi đơn nộp qua /chi
  if (don.telegram_id_nv) {
    await tgSendMessage(env.TELEGRAM_TOKEN, don.telegram_id_nv,
      `❌ <b>Đơn #${don.id} bị từ chối</b>\n\n` +
      `💰 ${formatVnd(don.so_tien)}\n` +
      `📝 ${htmlEscape(don.mo_ta)}\n\n` +
      `Lý do: <b>${htmlEscape(lyDoLabel(lyDoSlug))}</b>`
    );
  }

  // KHÔNG fire ceo-duyet và kt-nhan-tin (theo yêu cầu ABS: luồng từ chối không tính PASS)
}

// ─── 💸 Handle Đã chi ──────────────────────────────────────────────────────
async function handleDaChi(env, cb, don) {
  const msgChatId = cb.message.chat.id;
  const msgId = cb.message.message_id;

  if (don.trang_thai !== 'da-duyet') {
    await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, `Đơn chưa duyệt hoặc đã chi rồi: ${don.trang_thai}`);
    return;
  }

  await env.DC_DB.prepare(`
    UPDATE de_nghi_chi SET trang_thai = 'da-chi', chi_luc = datetime('now') WHERE id = ?
  `).bind(don.id).run();

  const footer = `💸 <b>Đã chi tiền</b> lúc ${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.\n` +
    `Hoàn tất đơn xin chi.`;

  await tgEditMessage(env.TELEGRAM_TOKEN, msgChatId, msgId, buildDonText(don, footer), null);
  await tgAnswerCallback(env.TELEGRAM_TOKEN, cb.id, '💸 Đã ghi nhận');

  // Báo NV kết quả cuối (Mức A: 1 tin cuối) — chỉ khi đơn nộp qua /chi
  if (don.telegram_id_nv) {
    await tgSendMessage(env.TELEGRAM_TOKEN, don.telegram_id_nv,
      `💸 <b>Đơn #${don.id} đã được chi</b>\n\n` +
      `💰 ${formatVnd(don.so_tien)}\n` +
      `📝 ${htmlEscape(don.mo_ta)}\n\n` +
      `<i>Tiền đã được chuyển. Vui lòng kiểm tra tài khoản.</i>`
    );
  }
}
