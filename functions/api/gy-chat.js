// POST /api/gy-chat?token=xxx — (public) nhân viên gửi 1 câu trả lời, AI hỏi tiếp.
// Khi AI kết thúc ([XONG]) và mọi nhân viên đã xong → tự tổng hợp + gửi Telegram CEO.
import {
  json, getIp, rateLimit, cleanText, runAI, MAX_LUOT,
  buildInterviewSystemPrompt, buildSynthesisSystemPrompt, tgSendMessage, htmlEscape
} from '../_lib-gy.js';

const TOKEN_RE = /^[0-9a-f]{48}$/;
const SITE = 'https://anhducceo.com';

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const ip = getIp(request);
  const ok = await rateLimit(env, ip, 'gy-chat', 40, 600);
  if (!ok) return json({ success: false, error: 'Bạn gửi hơi nhanh, nghỉ một chút rồi thử lại nhé.' }, 429);

  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  if (!TOKEN_RE.test(token)) return json({ success: false, error: 'Link không hợp lệ.' }, 400);

  let body;
  try { body = await request.json(); }
  catch { return json({ success: false, error: 'Dữ liệu không hợp lệ' }, 400); }
  const message = cleanText(body.message, 2000);
  if (!message) return json({ success: false, error: 'Bạn chưa nhập nội dung.' }, 400);

  const lm = await env.GY_DB.prepare(
    `SELECT lm.id, lm.ten, lm.vai_tro, lm.trang_thai, lm.so_luot, lm.ke_hoach_id,
            kh.tieu_de, kh.noi_dung, kh.muc_tieu
     FROM loi_moi lm JOIN ke_hoach kh ON kh.id = lm.ke_hoach_id
     WHERE lm.token = ?`
  ).bind(token).first();
  if (!lm) return json({ success: false, error: 'Link không tồn tại.' }, 404);
  if (lm.trang_thai === 'xong') {
    return json({ success: true, done: true, reply: 'Cuộc trò chuyện đã kết thúc. Cảm ơn bạn một lần nữa!' });
  }

  // Lưu câu trả lời của nhân viên
  await env.GY_DB.prepare(
    `INSERT INTO tin_nhan (loi_moi_id, vai_tro, noi_dung) VALUES (?, 'nguoi', ?)`
  ).bind(lm.id, message).run();
  const soLuot = (lm.so_luot || 0) + 1;
  await env.GY_DB.prepare(`UPDATE loi_moi SET so_luot = ? WHERE id = ?`).bind(soLuot, lm.id).run();

  // Dựng lịch sử hội thoại cho AI
  const msgs = await env.GY_DB.prepare(
    `SELECT vai_tro, noi_dung FROM tin_nhan WHERE loi_moi_id = ? ORDER BY id ASC`
  ).bind(lm.id).all();
  const plan = { tieu_de: lm.tieu_de, noi_dung: lm.noi_dung, muc_tieu: lm.muc_tieu };
  const sys = buildInterviewSystemPrompt(plan, lm, env.CONG_TY || 'công ty');
  const aiMessages = [{ role: 'system', content: sys }];
  for (const m of (msgs.results || [])) {
    aiMessages.push({ role: m.vai_tro === 'ai' ? 'assistant' : 'user', content: m.noi_dung });
  }
  // Hết hạn mức lượt → ép AI kết thúc
  if (soLuot >= MAX_LUOT) {
    aiMessages.push({ role: 'system', content: 'Cuộc trò chuyện đã đủ dài. Hãy cảm ơn nhân viên thật chân thành, chốt lại ngắn gọn, và kết thúc ngay bây giờ. Nhớ viết [XONG] ở dòng cuối.' });
  }

  let reply = '';
  try {
    reply = await runAI(env, aiMessages, { max_tokens: 600 });
  } catch (e) {
    console.error('AI reply lỗi:', e.message);
  }
  if (!reply) reply = 'Cảm ơn bạn đã chia sẻ. Bạn còn điều gì muốn nói thêm về kế hoạch này không?';

  // Phát hiện dấu kết thúc
  let done = /\[\s*XONG\s*\]/i.test(reply) || soLuot >= MAX_LUOT;
  reply = reply.replace(/\[\s*XONG\s*\]/ig, '').trim();
  if (!reply) reply = `Cảm ơn ${lm.ten} rất nhiều! Ý kiến của bạn sẽ được tổng hợp gửi tới ban lãnh đạo. Chúc bạn một ngày tốt lành 🙏`;

  await env.GY_DB.prepare(
    `INSERT INTO tin_nhan (loi_moi_id, vai_tro, noi_dung) VALUES (?, 'ai', ?)`
  ).bind(lm.id, reply).run();

  if (done) {
    await env.GY_DB.prepare(
      `UPDATE loi_moi SET trang_thai = 'xong', completed_at = datetime('now') WHERE id = ?`
    ).bind(lm.id).run();
    // Khi mọi người đã xong → tổng hợp ở chế độ nền (không bắt nhân viên chờ)
    ctx.waitUntil(tongHopNeuDu(env, lm.ke_hoach_id));
  }

  return json({ success: true, reply, done });
}

// Tổng hợp insight nếu toàn bộ lời mời của kế hoạch đã 'xong' và chưa tổng hợp.
async function tongHopNeuDu(env, keHoachId) {
  try {
    const counts = await env.GY_DB.prepare(
      `SELECT COUNT(*) AS tong, SUM(CASE WHEN trang_thai='xong' THEN 1 ELSE 0 END) AS xong
       FROM loi_moi WHERE ke_hoach_id = ?`
    ).bind(keHoachId).first();
    if (!counts || counts.tong === 0 || counts.xong < counts.tong) return;

    const existed = await env.GY_DB.prepare(
      `SELECT id FROM tong_hop WHERE ke_hoach_id = ?`
    ).bind(keHoachId).first();
    if (existed) return; // đã tổng hợp rồi

    const plan = await env.GY_DB.prepare(
      `SELECT tieu_de, muc_tieu FROM ke_hoach WHERE id = ?`
    ).bind(keHoachId).first();
    const invites = await env.GY_DB.prepare(
      `SELECT id, ten, vai_tro FROM loi_moi WHERE ke_hoach_id = ? ORDER BY id ASC`
    ).bind(keHoachId).all();

    // Gom transcript từng người
    let big = '';
    for (const inv of (invites.results || [])) {
      const tn = await env.GY_DB.prepare(
        `SELECT vai_tro, noi_dung FROM tin_nhan WHERE loi_moi_id = ? ORDER BY id ASC`
      ).bind(inv.id).all();
      big += `\n===== PHỎNG VẤN: ${inv.ten}${inv.vai_tro ? ' — ' + inv.vai_tro : ''} =====\n`;
      for (const m of (tn.results || [])) {
        big += `${m.vai_tro === 'ai' ? 'AI' : inv.ten}: ${m.noi_dung}\n`;
      }
    }
    big = big.slice(0, 16000);

    const sysT = buildSynthesisSystemPrompt(plan, env.CONG_TY || 'công ty');
    let report = '';
    try {
      report = await runAI(env, [
        { role: 'system', content: sysT },
        { role: 'user', content: `Dưới đây là toàn bộ nội dung phỏng vấn:\n${big}` }
      ], { max_tokens: 1500, temperature: 0.4 });
    } catch (e) {
      console.error('AI tổng hợp lỗi:', e.message);
    }
    if (!report) return;

    await env.GY_DB.prepare(
      `INSERT INTO tong_hop (ke_hoach_id, noi_dung) VALUES (?, ?)`
    ).bind(keHoachId, report).run();
    await env.GY_DB.prepare(
      `UPDATE ke_hoach SET trang_thai = 'da-tong-hop' WHERE id = ?`
    ).bind(keHoachId).run();

    // Gửi Telegram CEO
    if (env.TELEGRAM_TOKEN && env.CEO_CHAT_ID) {
      const head = `✅ <b>ĐÃ ĐỦ Ý KIẾN — BẢN TỔNG HỢP</b>\n📋 Kế hoạch: <b>${htmlEscape(plan.tieu_de)}</b>\n👥 ${counts.tong} nhân viên đã trả lời xong\n\n`;
      const foot = `\n\n<i>Xem đầy đủ tại ${SITE}/gop-y</i>`;
      const room = 4096 - head.length - foot.length - 20;
      let bodyTxt = htmlEscape(report);
      if (bodyTxt.length > room) bodyTxt = bodyTxt.slice(0, room) + '…';
      await tgSendMessage(env.TELEGRAM_TOKEN, env.CEO_CHAT_ID, head + bodyTxt + foot);
    }
  } catch (e) {
    console.error('tongHopNeuDu lỗi:', e.message);
  }
}
