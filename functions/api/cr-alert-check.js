// /api/cr-alert-check — quét đơn rủi ro, bắn Telegram cho CEO.
// Gọi được bằng: (1) admin đang đăng nhập (nút "Kiểm tra ngay"), hoặc (2) ?key=CR_ALERT_KEY (lịch tự chạy).
// Chống bắn trùng: mỗi đơn + loại cảnh báo chỉ báo 1 lần/ngày (bảng canh_bao_log).
import { json } from '../_lib.js';
import { getUser, getSetting } from '../_lib-cr.js';

function vnd(n){ return (Number(n)||0).toLocaleString('vi-VN') + 'đ'; }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

async function run(env, request) {
  // ── Xác thực: admin session HOẶC key bí mật ──
  const url = new URL(request.url);
  const key = url.searchParams.get('key') || '';
  let okAuth = false;
  if (env.CR_ALERT_KEY && key && key === env.CR_ALERT_KEY) okAuth = true;
  if (!okAuth) {
    const user = await getUser(request, env);
    if (user && user.vai_tro === 'admin') okAuth = true;
  }
  if (!okAuth) return json({ success: false, error: 'Không có quyền' }, 401);

  const stuckDays = parseInt(await getSetting(env, 'alert_stuck_days', '5'), 10) || 5;
  const newHours  = parseInt(await getSetting(env, 'alert_new_hours', '24'), 10) || 24;
  const shipDays  = parseInt(await getSetting(env, 'alert_ship_days', '2'), 10) || 2;

  const ngayRow = await env.KH_DB.prepare(`SELECT date('now','+7 hours') AS d`).first();
  const ngay = ngayRow.d;

  const groups = [
    { loai: 'ke_lau', tieu_de: `⏳ Kẹt quá ${stuckDays} ngày không động tới`,
      sql: `SELECT id, ho_ten, gia_tri, trang_thai, nhom_phu_trach FROM khach_hang
            WHERE trang_thai NOT IN ('Đã giao','Đã hoàn thành')
              AND COALESCE(last_activity_at, updated_at, created_at) < datetime('now', ?)
            ORDER BY gia_tri DESC LIMIT 30`,
      bind: [`-${stuckDays} days`] },
    { loai: 'chua_xu_ly', tieu_de: `📨 Đơn mới chờ xử lý quá ${newHours} giờ`,
      sql: `SELECT id, ho_ten, gia_tri, trang_thai, nhom_phu_trach FROM khach_hang
            WHERE trang_thai = 'Đã nhận đơn'
              AND created_at < datetime('now', ?)
            ORDER BY created_at ASC LIMIT 30`,
      bind: [`-${newHours} hours`] },
    { loai: 'sap_tre_ship', tieu_de: `🚚 Sắp/đã trễ hạn ship (trong ${shipDays} ngày)`,
      sql: `SELECT id, ho_ten, gia_tri, trang_thai, han_ship FROM khach_hang
            WHERE han_ship IS NOT NULL AND han_ship != ''
              AND date(han_ship) <= date('now', ?)
              AND trang_thai NOT IN ('Đã giao','Đã hoàn thành')
            ORDER BY han_ship ASC LIMIT 30`,
      bind: [`+${shipDays} days`] }
  ];

  const blocks = [];
  let total = 0;

  for (const g of groups) {
    const { results } = await env.KH_DB.prepare(g.sql).bind(...g.bind).all();
    const fresh = [];
    for (const r of results) {
      // chống trùng trong ngày
      try {
        await env.KH_DB.prepare(
          `INSERT INTO canh_bao_log (khach_hang_id, loai, ngay) VALUES (?, ?, ?)`
        ).bind(r.id, g.loai, ngay).run();
        fresh.push(r);
      } catch { /* đã báo hôm nay → bỏ qua */ }
    }
    if (fresh.length) {
      total += fresh.length;
      const lines = fresh.map(r => {
        const extra = g.loai === 'sap_tre_ship' ? ` · hạn ${esc(r.han_ship)}` : ` · ${esc(r.trang_thai)}`;
        const nh = r.nhom_phu_trach ? ` · ${esc(r.nhom_phu_trach)}` : '';
        return `• <b>${esc(r.ho_ten)}</b> — ${vnd(r.gia_tri)}${extra}${nh}`;
      });
      blocks.push(`<b>${g.tieu_de}</b> (${fresh.length})\n${lines.join('\n')}`);
    }
  }

  if (total > 0) {
    const text = `🔔 <b>Báo động CRM DAKUHO</b>\n\n${blocks.join('\n\n')}\n\n👉 Xem: https://anhducceo.com/crm/khach/`;
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.CEO_CHAT_ID, text, parse_mode: 'HTML', disable_web_page_preview: true })
    });
  }

  return json({ success: true, total, sent: total > 0 });
}

export async function onRequestGet({ request, env })  { return run(env, request); }
export async function onRequestPost({ request, env }) { return run(env, request); }
