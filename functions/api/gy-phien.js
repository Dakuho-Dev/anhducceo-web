// GET /api/gy-phien?token=xxx — (public) mở phiên phỏng vấn theo link riêng.
// Nếu chưa có tin nhắn nào: AI chủ động chào + đặt câu hỏi đầu tiên.
import { json, runAI, buildInterviewSystemPrompt, htmlEscape } from '../_lib-gy.js';

const TOKEN_RE = /^[0-9a-f]{48}$/;

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || '';
  if (!TOKEN_RE.test(token)) return json({ success: false, error: 'Link không hợp lệ.' }, 400);

  const lm = await env.GY_DB.prepare(
    `SELECT lm.id, lm.ten, lm.vai_tro, lm.trang_thai, lm.ke_hoach_id,
            kh.tieu_de, kh.noi_dung, kh.muc_tieu
     FROM loi_moi lm JOIN ke_hoach kh ON kh.id = lm.ke_hoach_id
     WHERE lm.token = ?`
  ).bind(token).first();

  if (!lm) return json({ success: false, error: 'Link không tồn tại hoặc đã bị thu hồi.' }, 404);

  const msgs = await env.GY_DB.prepare(
    `SELECT vai_tro, noi_dung FROM tin_nhan WHERE loi_moi_id = ? ORDER BY id ASC`
  ).bind(lm.id).all();
  let history = msgs.results || [];

  // Đã kết thúc → trả về để hiển thị chỉ đọc
  if (lm.trang_thai === 'xong') {
    return json({ success: true, done: true, ten: lm.ten, tieu_de: lm.tieu_de, tin_nhan: history });
  }

  // Chưa có tin nhắn → AI chủ động mở lời
  if (history.length === 0) {
    const plan = { tieu_de: lm.tieu_de, noi_dung: lm.noi_dung, muc_tieu: lm.muc_tieu };
    const sys = buildInterviewSystemPrompt(plan, lm, env.CONG_TY || 'công ty');
    let opening = '';
    try {
      opening = await runAI(env, [
        { role: 'system', content: sys },
        { role: 'user', content: '(Nhân viên vừa mở cuộc trò chuyện. Hãy chào hỏi thật ấm áp bằng tên họ, nói ngắn gọn mục đích + cam kết riêng tư không đánh giá, rồi đặt 1 câu hỏi mở đầu tiên về kế hoạch.)' }
      ], { max_tokens: 500 });
    } catch (e) {
      console.error('AI opening lỗi:', e.message);
    }
    if (!opening) {
      opening = `Chào ${lm.ten}! Mình là trợ lý AI của công ty. Cảm ơn bạn đã dành thời gian. Đây là cuộc trò chuyện riêng tư, mình rất mong nghe góc nhìn thật của bạn về kế hoạch "${lm.tieu_de}". Bạn cứ thoải mái nhé — đầu tiên, cảm nhận chung của bạn về kế hoạch này thế nào?`;
    }
    await env.GY_DB.prepare(
      `INSERT INTO tin_nhan (loi_moi_id, vai_tro, noi_dung) VALUES (?, 'ai', ?)`
    ).bind(lm.id, opening).run();
    await env.GY_DB.prepare(
      `UPDATE loi_moi SET trang_thai = 'dang-tra-loi' WHERE id = ? AND trang_thai = 'chua-mo'`
    ).bind(lm.id).run();
    history = [{ vai_tro: 'ai', noi_dung: opening }];
  }

  return json({ success: true, done: false, ten: lm.ten, tieu_de: lm.tieu_de, tin_nhan: history });
}
