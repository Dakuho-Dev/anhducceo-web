// POST /api/dat-lich
// Creates a booking, sends confirmation email + Telegram notification

// Secrets (RESEND_API_KEY, TELEGRAM_TOKEN) đọc từ két sắt Cloudflare qua env — KHÔNG hardcode.
// CEO_CHAT_ID lấy từ [vars] trong wrangler.toml.
const FROM_EMAIL = 'lich@anhducceo.com';
const CEO_NAME = 'Nguyễn Anh Đức';
// Chỉ cho phép chính trang anhducceo.com gọi (không cho website lạ).
const ALLOWED_ORIGIN = 'https://anhducceo.com';

// Lấy IP người gọi
function getIp(request) {
  return request.headers.get('CF-Connecting-IP') ||
         request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
         'unknown';
}

// Chốt giới hạn lượt (D1-backed): trả true nếu CÒN trong giới hạn.
async function rateLimit(env, ip, action, max, windowSeconds) {
  if (!ip) ip = 'unknown';
  const row = await env.abs_booking.prepare(
    `SELECT COUNT(*) AS c FROM rate_limit WHERE ip = ? AND action = ? AND created_at > datetime('now', '-${windowSeconds} seconds')`
  ).bind(ip, action).first();
  if (row && row.c >= max) return false;
  await env.abs_booking.prepare(`INSERT INTO rate_limit (ip, action) VALUES (?, ?)`).bind(ip, action).run();
  await env.abs_booking.prepare(`DELETE FROM rate_limit WHERE created_at < datetime('now', '-1 day')`).run();
  return true;
}

// Khử độc cho HTML (email) + Telegram (parse_mode HTML)
function htmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Khử độc cho file lịch .ics (chuẩn iCalendar): chặn chèn dòng/thuộc tính lạ
function icsEscape(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

// Người gác Turnstile: xác minh "vé qua cửa" với Cloudflare.
// Nếu chưa cấu hình secret thì bỏ qua (không khóa cứng hệ thống).
async function verifyTurnstile(token, ip, secret) {
  if (!secret) return true;
  if (!token) return false;
  const form = new URLSearchParams();
  form.append('secret', secret);
  form.append('response', token);
  if (ip && ip !== 'unknown') form.append('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const d = await r.json();
    return !!d.success;
  } catch { return false; }
}

export async function onRequestPost({ request, env }) {
  // Handle CORS preflight
  if (request.method === 'OPTIONS') {
    return corsResponse();
  }

  // Chốt chống spam: mỗi IP tối đa 5 phiếu / giờ
  const ip = getIp(request);
  const okRate = await rateLimit(env, ip, 'dat-lich', 5, 3600);
  if (!okRate) {
    return json({ success: false, error: 'Bạn đã đặt quá nhiều lần. Vui lòng thử lại sau 1 giờ.' }, 429);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ success: false, error: 'Invalid JSON' }, 400);
  }

  const { name, email, phone, topic, note, date, time_start, time_end } = body;

  // Validate required fields
  if (!name || !email || !topic || !date || !time_start || !time_end) {
    return json({ success: false, error: 'Thiếu thông tin bắt buộc' }, 400);
  }

  // Người gác Turnstile: xác minh không phải bot
  const okHuman = await verifyTurnstile(body.turnstileToken, ip, env.TURNSTILE_SECRET);
  if (!okHuman) {
    return json({ success: false, error: 'Xác minh chống bot thất bại, vui lòng tải lại trang và thử lại.' }, 403);
  }

  // Kiểm tra định dạng ngày (YYYY-MM-DD) + giờ (HH:MM) — chống dữ liệu rác
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time_start) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time_end)) {
    return json({ success: false, error: 'Ngày hoặc giờ không hợp lệ' }, 400);
  }

  // Giới hạn độ dài các trường chữ (chống nhồi dữ liệu khổng lồ)
  if (String(name).length > 100 || String(email).length > 100 ||
      String(topic).length > 200 || String(phone || '').length > 30 ||
      String(note || '').length > 1000) {
    return json({ success: false, error: 'Dữ liệu quá dài' }, 400);
  }

  // Email format check
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ success: false, error: 'Email không hợp lệ' }, 400);
  }

  // 24h advance check
  const now = new Date();
  const bookingTime = new Date(date + 'T' + time_start + ':00+07:00');
  if ((bookingTime - now) < 24 * 60 * 60 * 1000) {
    return json({ success: false, error: 'Cần đặt lịch trước ít nhất 24 giờ' }, 400);
  }

  // Check slot is still available
  const existing = await env.abs_booking
    .prepare('SELECT id FROM bookings WHERE date = ? AND time_start = ? AND status != ?')
    .bind(date, time_start, 'cancelled')
    .first();

  if (existing) {
    return json({ success: false, error: 'Khung giờ này đã được đặt, vui lòng chọn giờ khác!' }, 409);
  }

  // Save booking to D1
  const result = await env.abs_booking
    .prepare(`INSERT INTO bookings (name, email, phone, topic, date, time_start, time_end, status)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed')`)
    .bind(name, email, phone || '', topic, date, time_start, time_end)
    .run();

  const bookingId = result.meta?.last_row_id;

  // Format date Vietnamese
  const dateObj = new Date(date + 'T00:00:00');
  const weekdays = ['Chủ nhật','Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy'];
  const dayName = weekdays[dateObj.getDay()];
  const dateVi = `${dayName}, ${dateObj.getDate()}/${dateObj.getMonth()+1}/${dateObj.getFullYear()}`;

  // Generate .ics calendar file
  const icsContent = generateICS({ name, email, date, time_start, time_end, topic, note });

  // Send confirmation email via Resend
  await sendConfirmationEmail({ name, email, dateVi, time_start, time_end, topic, icsContent, resendKey: env.RESEND_API_KEY });

  // Send Telegram notification to CEO
  await sendTelegramNotification({ name, email, phone, dateVi, time_start, time_end, topic, note, bookingId, telegramToken: env.TELEGRAM_TOKEN, chatId: env.CEO_CHAT_ID });

  return json({ success: true, bookingId });
}

export async function onRequestOptions() {
  return corsResponse();
}

// ─── ICS Generator ───────────────────────────────────────────────────────────
function generateICS({ name, email, date, time_start, time_end, topic, note }) {
  const dtStart = formatICSDate(date, time_start);
  const dtEnd = formatICSDate(date, time_end);
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DAKUHO//AnhDucCEO//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:booking-${date}-${time_start.replace(':','')}@anhducceo.com`,
    `DTSTAMP:${now}`,
    `DTSTART;TZID=Asia/Ho_Chi_Minh:${dtStart}`,
    `DTEND;TZID=Asia/Ho_Chi_Minh:${dtEnd}`,
    `SUMMARY:Tư vấn 1:1 với ${icsEscape(CEO_NAME)} — ${icsEscape(topic)}`,
    `DESCRIPTION:Chủ đề: ${icsEscape(topic)}\\n${note ? 'Ghi chú: ' + icsEscape(note) + '\\n' : ''}\\nCảm ơn bạn đã đặt lịch!`,
    `ORGANIZER;CN=${icsEscape(CEO_NAME)}:mailto:${FROM_EMAIL}`,
    `ATTENDEE;CN=${icsEscape(name)};RSVP=TRUE:mailto:${icsEscape(email)}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Nhắc nhở: Buổi tư vấn bắt đầu sau 30 phút',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
}

function formatICSDate(date, time) {
  return date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
}

// ─── Send Email via Resend ────────────────────────────────────────────────────
async function sendConfirmationEmail({ name, email, dateVi, time_start, time_end, topic, icsContent, resendKey }) {
  const icsBase64 = btoa(unescape(encodeURIComponent(icsContent)));

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><style>
  body { font-family: Inter, Arial, sans-serif; background: #f9fafb; margin: 0; padding: 0; }
  .wrap { max-width: 560px; margin: 32px auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
  .header { background: #F1641E; padding: 32px 32px 24px; color: white; }
  .header h1 { margin: 0 0 4px; font-size: 22px; }
  .header p { margin: 0; opacity: 0.85; font-size: 14px; }
  .body { padding: 32px; }
  .info-box { background: #fff3ec; border-radius: 12px; padding: 20px; margin: 20px 0; border: 1px solid #fde0cc; }
  .info-row { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
  .info-row:last-child { margin-bottom: 0; }
  .label { color: #9ca3af; }
  .value { font-weight: 600; color: #111827; }
  .note { font-size: 13px; color: #6b7280; margin-top: 20px; padding-top: 20px; border-top: 1px solid #f3f4f6; }
  .footer { background: #f9fafb; padding: 20px 32px; text-align: center; font-size: 12px; color: #9ca3af; }
</style></head>
<body>
<div class="wrap">
  <div class="header">
    <h1>✅ Đặt lịch thành công!</h1>
    <p>Xác nhận tư vấn 1:1 với ${CEO_NAME}</p>
  </div>
  <div class="body">
    <p style="font-size:15px;color:#374151">Xin chào <strong>${htmlEscape(name)}</strong>,</p>
    <p style="font-size:14px;color:#6b7280">Lịch tư vấn của bạn đã được xác nhận. File <strong>.ics</strong> đính kèm — bạn có thể thêm vào Google Calendar / Outlook.</p>

    <div class="info-box">
      <div class="info-row">
        <span class="label">📅 Ngày</span>
        <span class="value">${dateVi}</span>
      </div>
      <div class="info-row">
        <span class="label">⏰ Giờ</span>
        <span class="value">${time_start} – ${time_end} (45 phút)</span>
      </div>
      <div class="info-row">
        <span class="label">💬 Chủ đề</span>
        <span class="value">${htmlEscape(topic)}</span>
      </div>
      <div class="info-row">
        <span class="label">👤 Tư vấn bởi</span>
        <span class="value">${CEO_NAME} — CEO DAKUHO</span>
      </div>
    </div>

    <p style="font-size:14px;color:#374151">Link gặp mặt sẽ được gửi riêng trước buổi hẹn. Nếu cần thay đổi, vui lòng liên hệ sớm qua Facebook.</p>

    <div class="note">
      📎 File lịch <strong>booking.ics</strong> đính kèm trong email này — click để thêm vào lịch của bạn.
    </div>
  </div>
  <div class="footer">
    <strong>Nguyễn Anh Đức</strong> · CEO & Founder DAKUHO · anhducceo.com<br/>
    <a href="https://web.facebook.com/kcvn.anhduc" style="color:#F1641E">Facebook</a>
  </div>
</div>
</body>
</html>`;

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: `${CEO_NAME} <${FROM_EMAIL}>`,
      to: [email],
      subject: `✅ Xác nhận lịch tư vấn ${time_start} ${dateVi}`,
      html,
      attachments: [{
        filename: 'lich-tu-van.ics',
        content: icsBase64
      }]
    })
  });
}

// ─── Telegram Notification ────────────────────────────────────────────────────
async function sendTelegramNotification({ name, email, phone, dateVi, time_start, time_end, topic, note, bookingId, telegramToken, chatId }) {
  const msg = `📅 <b>ĐẶT LỊCH MỚI #${bookingId}</b>\n\n` +
    `👤 <b>${htmlEscape(name)}</b>\n` +
    `📧 ${htmlEscape(email)}\n` +
    `📱 ${htmlEscape(phone || 'Không có')}\n\n` +
    `📆 ${htmlEscape(dateVi)}\n` +
    `⏰ ${htmlEscape(time_start)} – ${htmlEscape(time_end)}\n` +
    `💬 ${htmlEscape(topic)}\n` +
    (note ? `📝 ${htmlEscape(note)}\n` : '') +
    `\n<i>Kiểm tra tại anhducceo.com/dat-lich</i>`;

  await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: msg,
      parse_mode: 'HTML'
    })
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}

function corsResponse() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    }
  });
}
