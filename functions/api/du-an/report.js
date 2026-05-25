// POST /api/du-an/report — đọc Google Sheet (CSV), so với lần trước, AI tóm tắt, lưu + báo Telegram.
import {
  json, unauthorized, requireDuAuth, getIp, rateLimit,
  csvToTasks, diffTasks, summarizeStats, formatViDate,
  buildReportSystemPrompt, buildReportUserMsg, runAI, fallbackSummary,
  tgSendMessage, htmlEscape
} from '../../_lib-du.js';

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  const token = await requireDuAuth(request, env);
  if (!token) return unauthorized();

  const ip = getIp(request);
  if (!await rateLimit(env, ip, 'du-report', 20, 60)) {
    return json({ success: false, error: 'Bạn bấm hơi nhanh, nghỉ vài giây rồi thử lại nhé.' }, 429);
  }

  const csvUrl = env.DUAN_CSV_URL;
  if (!csvUrl) return json({ success: false, error: 'Chưa cấu hình link Google Sheet (DUAN_CSV_URL).' }, 500);

  // Đọc CSV từ Google (server-side — link CSV không lộ ra trình duyệt).
  let text;
  try {
    const res = await fetch(csvUrl, { headers: { 'Accept': 'text/csv' } });
    if (!res.ok) {
      return json({ success: false, error: `Không đọc được Google Sheet (mã ${res.status}). Kiểm tra link CSV còn được publish không.` }, 502);
    }
    text = await res.text();
  } catch {
    return json({ success: false, error: 'Lỗi kết nối tới Google Sheet.' }, 502);
  }

  const tasks = csvToTasks(text);
  if (tasks.length === 0) {
    return json({ success: false, error: 'Sheet trống hoặc sai tên cột. Cần đúng cột: Đầu việc, Tên shop, Người phụ trách, Trạng thái, Cập nhật mới nhất, Hạn.' }, 422);
  }

  const prevRow = await env.DUAN_DB.prepare(
    `SELECT rows_json, fetched_at FROM snapshot WHERE id = 1`
  ).first();
  const prevTasks = prevRow ? JSON.parse(prevRow.rows_json) : null;
  const firstTime = !prevTasks;
  const changes = firstTime ? [] : diffTasks(prevTasks, tasks);
  const unchanged = !firstTime && changes.length === 0;
  const stats = summarizeStats(tasks);

  let summary;
  if (unchanged) {
    summary = `Không có thay đổi nào so với lần xem trước.\nHiện ${stats.done}/${stats.total} việc đã xong · đang làm ${stats.counts['Đang làm']} · gặp khó ${stats.counts['Đang gặp khó']} · chưa làm ${stats.counts['Chưa làm']}.`;
  } else {
    try {
      summary = await runAI(env, [
        { role: 'system', content: buildReportSystemPrompt(env.CONG_TY || 'DAKUHO') },
        { role: 'user', content: buildReportUserMsg({
            projectName: env.DUAN_PROJECT || 'Dự án',
            deadlineVi: formatViDate(env.DUAN_DEADLINE),
            firstTime, changes, tasks, stats
          }) }
      ], { max_tokens: 400, temperature: 0.4 });
    } catch (e) {
      console.error('AI lỗi:', e.message);
    }
    if (!summary) summary = fallbackSummary(stats, changes, firstTime);
  }

  const now = new Date().toISOString();
  await env.DUAN_DB.prepare(
    `INSERT INTO snapshot (id, rows_json, summary, fetched_at) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET rows_json = excluded.rows_json, summary = excluded.summary, fetched_at = excluded.fetched_at`
  ).bind(JSON.stringify(tasks), summary, now).run();

  // Telegram CEO chỉ khi CÓ báo cáo mới (lần đầu hoặc có thay đổi).
  let telegramSent = false;
  if (!unchanged && env.TELEGRAM_TOKEN && env.CEO_CHAT_ID) {
    const head = `📊 <b>BÁO CÁO DỰ ÁN — ${htmlEscape(env.DUAN_PROJECT || 'Dự án')}</b>\n⏳ Hạn: ${htmlEscape(formatViDate(env.DUAN_DEADLINE))} · ${stats.done}/${stats.total} việc xong\n\n`;
    const foot = `\n\n<i>Xem bảng Kanban: https://anhducceo.com/du-an</i>`;
    let bodyTxt = htmlEscape(summary);
    const room = 4096 - head.length - foot.length - 20;
    if (bodyTxt.length > room) bodyTxt = bodyTxt.slice(0, room) + '…';
    try {
      const r = await tgSendMessage(env.TELEGRAM_TOKEN, env.CEO_CHAT_ID, head + bodyTxt + foot);
      telegramSent = r.ok;
    } catch (e) {
      console.error('Telegram lỗi:', e.message);
    }
  }

  return json({
    success: true,
    summary, changes, unchanged, firstTime,
    tasks, stats,
    project: env.DUAN_PROJECT || 'Dự án',
    deadline: env.DUAN_DEADLINE || '',
    deadline_vi: formatViDate(env.DUAN_DEADLINE),
    fetched_at: now,
    prev_fetched_at: prevRow ? prevRow.fetched_at : null,
    telegram_sent: telegramSent
  });
}
