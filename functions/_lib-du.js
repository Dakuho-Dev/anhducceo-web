// Bài 18 — Theo dõi dự án qua Google Sheet + AI.
// Đọc 1 sheet đã publish CSV, so với lần xem trước, Llama 3.3 tóm tắt thay đổi.
// Dùng DUAN_DB (abs-du-an) + binding AI (Workers AI) + TELEGRAM_TOKEN/CEO_CHAT_ID (reuse).

export const COOKIE_NAME_DU = 'du_session';
export const SESSION_HOURS = 24;
export const AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// 4 trạng thái cố định = 4 cột Kanban.
export const STATUSES = ['Chưa làm', 'Đang làm', 'Đang gặp khó', 'Xong'];

// ─── Response helpers ────────────────────────────────────────────────────────
export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders }
  });
}

export function unauthorized() {
  return json({ success: false, error: 'Chưa đăng nhập' }, 401);
}

// ─── Cookie + session ────────────────────────────────────────────────────────
export function readCookie(request, name) {
  const cookie = request.headers.get('Cookie') || '';
  for (const part of cookie.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v || '');
  }
  return null;
}

export function buildSessionCookie(token, hours = SESSION_HOURS) {
  const maxAge = hours * 3600;
  return `${COOKIE_NAME_DU}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie() {
  return `${COOKIE_NAME_DU}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function requireDuAuth(request, env) {
  const token = readCookie(request, COOKIE_NAME_DU);
  if (!token) return null;
  await env.DUAN_DB.prepare(`DELETE FROM session_du WHERE expires_at < datetime('now')`).run();
  const row = await env.DUAN_DB.prepare(
    `SELECT token FROM session_du WHERE token = ? AND expires_at > datetime('now')`
  ).bind(token).first();
  return row ? token : null;
}

// ─── Crypto + compare ──────────────────────────────────────────────────────────
export function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function randomToken(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function htmlEscape(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ─── Rate limit (D1-backed) ──────────────────────────────────────────────────
export async function rateLimit(env, ip, action, max, windowSeconds) {
  if (!ip) ip = 'unknown';
  const row = await env.DUAN_DB.prepare(
    `SELECT COUNT(*) AS c FROM rate_limit_du WHERE ip = ? AND action = ? AND created_at > datetime('now', '-${windowSeconds} seconds')`
  ).bind(ip, action).first();
  if (row && row.c >= max) return false;
  await env.DUAN_DB.prepare(`INSERT INTO rate_limit_du (ip, action) VALUES (?, ?)`).bind(ip, action).run();
  await env.DUAN_DB.prepare(`DELETE FROM rate_limit_du WHERE created_at < datetime('now', '-1 day')`).run();
  return true;
}

export function getIp(request) {
  return request.headers.get('CF-Connecting-IP') ||
         request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
         'unknown';
}

// ─── CSV parse (RFC-4180, hỗ trợ dấu phẩy + xuống dòng trong ô có ngoặc kép) ───
export function parseCSV(text) {
  const rows = [];
  let field = '', row = [], inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* bỏ qua */ }
      else field += c;
    }
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// Chuyển CSV → danh sách công việc, map theo TÊN cột (không phụ thuộc thứ tự).
export function csvToTasks(text) {
  const grid = parseCSV(text).filter(r => r.some(c => (c || '').trim() !== ''));
  if (grid.length === 0) return [];
  const headers = grid[0].map(h => (h || '').trim().toLowerCase());
  const idx = name => headers.indexOf(name.toLowerCase());
  const iTask = idx('Đầu việc'), iShop = idx('Tên shop'), iWho = idx('Người phụ trách'),
        iStatus = idx('Trạng thái'), iUpd = idx('Cập nhật mới nhất'), iHan = idx('Hạn');
  const tasks = [];
  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    const get = i => (i >= 0 && i < row.length ? (row[i] || '').trim() : '');
    const task = get(iTask);
    if (!task) continue;
    tasks.push({
      task, shop: get(iShop), who: get(iWho),
      status: get(iStatus), update: get(iUpd), han: get(iHan)
    });
  }
  return tasks;
}

export function normStatus(s) {
  const t = (s || '').trim().toLowerCase();
  for (const st of STATUSES) if (st.toLowerCase() === t) return st;
  return 'Chưa làm';
}

// So sánh 2 lần chụp → danh sách thay đổi dạng chữ (cho AI đọc).
export function diffTasks(prev, cur) {
  const pMap = new Map(prev.map(t => [t.task, t]));
  const cMap = new Map(cur.map(t => [t.task, t]));
  const changes = [];
  for (const t of cur) {
    const p = pMap.get(t.task);
    if (!p) { changes.push(`MỚI: "${t.task}" (shop ${t.shop || '—'}, phụ trách ${t.who || '—'}) — ${t.status || '—'}`); continue; }
    if ((p.status || '') !== (t.status || '')) changes.push(`"${t.task}": trạng thái ${p.status || '—'} → ${t.status || '—'}`);
    if ((p.update || '') !== (t.update || '')) changes.push(`"${t.task}": cập nhật mới — ${t.update || '(trống)'}`);
    if ((p.han || '') !== (t.han || '')) changes.push(`"${t.task}": đổi hạn ${p.han || '—'} → ${t.han || '—'}`);
  }
  for (const t of prev) if (!cMap.has(t.task)) changes.push(`ĐÃ XÓA: "${t.task}"`);
  return changes;
}

export function summarizeStats(tasks) {
  const counts = { 'Chưa làm': 0, 'Đang làm': 0, 'Đang gặp khó': 0, 'Xong': 0 };
  for (const t of tasks) counts[normStatus(t.status)]++;
  return { counts, total: tasks.length, done: counts['Xong'] };
}

export function formatViDate(iso) {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

// ─── Workers AI (Llama 3.3) ──────────────────────────────────────────────────
export async function runAI(env, messages, { max_tokens = 400, temperature = 0.4 } = {}) {
  const out = await env.AI.run(AI_MODEL, { messages, max_tokens, temperature });
  return (out && typeof out.response === 'string') ? out.response.trim() : '';
}

export function buildReportSystemPrompt(congTy) {
  return `Bạn là trợ lý điều hành dự án của công ty ${congTy}, báo cáo trực tiếp cho CEO đang rất bận.
Nhiệm vụ: đọc tình hình tiến độ một dự án và tóm tắt cho CEO ĐÚNG 5 DÒNG.
QUY TẮC:
- Mỗi dòng bắt đầu bằng "- ", mỗi dòng đúng 1 ý ngắn gọn (tối đa ~25 từ).
- Tiếng Việt, đi thẳng vấn đề, đọc lọt trên màn hình điện thoại.
- Ưu tiên nêu: việc ĐANG GẶP KHÓ, việc TRỄ HẠN, việc vừa thay đổi quan trọng, và tiến độ tổng thể (bao nhiêu việc đã xong / tổng).
- Nếu có việc gặp khó, nói rõ tên việc và ai phụ trách để CEO biết hỏi ai.
- TUYỆT ĐỐI không bịa số liệu ngoài dữ liệu được cung cấp. Không markdown bảng, không tiêu đề. CHỈ 5 dòng.`;
}

export function buildReportUserMsg({ projectName, deadlineVi, firstTime, changes, tasks, stats }) {
  const lines = [];
  lines.push(`DỰ ÁN: ${projectName}`);
  lines.push(`HẠN HOÀN TẤT: ${deadlineVi}`);
  lines.push(`TIẾN ĐỘ: ${stats.done}/${stats.total} việc đã Xong · Đang làm ${stats.counts['Đang làm']} · Đang gặp khó ${stats.counts['Đang gặp khó']} · Chưa làm ${stats.counts['Chưa làm']}`);
  lines.push('');
  if (firstTime) {
    lines.push('Đây là LẦN XEM ĐẦU TIÊN — chưa có mốc trước để so. Hãy tóm tắt bức tranh tổng thể hiện tại.');
  } else if (changes.length === 0) {
    lines.push('Không có thay đổi nào so với lần xem trước.');
  } else {
    lines.push(`THAY ĐỔI SO VỚI LẦN XEM TRƯỚC (${changes.length} thay đổi):`);
    for (const c of changes) lines.push(`• ${c}`);
  }
  lines.push('');
  lines.push('DANH SÁCH VIỆC HIỆN TẠI:');
  for (const t of tasks) {
    lines.push(`• [${normStatus(t.status)}] ${t.task} — shop ${t.shop || '—'}, ${t.who || '—'}, hạn ${t.han || '—'}${t.update ? `, cập nhật: ${t.update}` : ''}`);
  }
  let msg = lines.join('\n');
  if (msg.length > 12000) msg = msg.slice(0, 12000);
  return msg;
}

export function fallbackSummary(stats, changes, firstTime) {
  const l = [];
  l.push(`- Tiến độ: ${stats.done}/${stats.total} việc đã xong.`);
  l.push(`- Đang làm ${stats.counts['Đang làm']} việc, chưa làm ${stats.counts['Chưa làm']} việc.`);
  l.push(`- Đang gặp khó: ${stats.counts['Đang gặp khó']} việc${stats.counts['Đang gặp khó'] ? ' — cần chú ý.' : '.'}`);
  l.push(firstTime ? '- Đây là lần xem đầu tiên, chưa có mốc trước để so sánh.' : `- Có ${changes.length} thay đổi so với lần xem trước.`);
  l.push('- (AI tạm thời bận, đây là tóm tắt nhanh từ hệ thống.)');
  return l.join('\n');
}

// ─── Telegram ────────────────────────────────────────────────────────────────
export async function tgSendMessage(token, chatId, text) {
  return fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
}
