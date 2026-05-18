// GET /api/duyet-chi/kt-export — kế toán xuất CSV toàn bộ đơn
// Auth required.

import { requireKtAuth, unauthorized, nhomLabel, lyDoLabel } from '../../_lib-dc.js';

function csvEscape(v) {
  if (v == null) return '';
  const s = String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

const TRANG_THAI_LABEL = {
  'cho-duyet': 'Chờ duyệt',
  'da-duyet': 'Đã duyệt',
  'da-chi': 'Đã chi',
  'tu-choi': 'Từ chối',
  'het-han': 'Hết hạn'
};

export async function onRequestGet({ request, env }) {
  const token = await requireKtAuth(request, env);
  if (!token) return unauthorized();

  const { results } = await env.DC_DB.prepare(`
    SELECT id, ho_ten_nv, so_tien, nhom_chi, mo_ta, tra_cho_ai, link_hoa_don,
           nguoi_xu_ly, trang_thai, ly_do_tu_choi, tao_luc, duyet_luc, chi_luc
    FROM de_nghi_chi ORDER BY tao_luc DESC
  `).all();

  const header = ['ID','Họ tên NV','Số tiền (VND)','Nhóm chi','Mô tả','Trả cho ai','Link hóa đơn','Người xử lý','Trạng thái','Lý do từ chối','Tạo lúc','Duyệt lúc','Chi lúc'];
  const lines = [header.join(',')];

  for (const r of (results || [])) {
    lines.push([
      r.id,
      csvEscape(r.ho_ten_nv),
      r.so_tien,
      csvEscape(nhomLabel(r.nhom_chi)),
      csvEscape(r.mo_ta),
      csvEscape(r.tra_cho_ai),
      csvEscape(r.link_hoa_don || ''),
      csvEscape(r.nguoi_xu_ly === 'sep' ? 'Sếp' : 'Kế toán'),
      csvEscape(TRANG_THAI_LABEL[r.trang_thai] || r.trang_thai),
      csvEscape(r.ly_do_tu_choi ? lyDoLabel(r.ly_do_tu_choi) : ''),
      csvEscape(r.tao_luc || ''),
      csvEscape(r.duyet_luc || ''),
      csvEscape(r.chi_luc || '')
    ].join(','));
  }

  const csv = '﻿' + lines.join('\n');  // BOM cho Excel mở UTF-8 đúng
  const today = new Date().toISOString().slice(0, 10);

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="duyet-chi-${today}.csv"`
    }
  });
}
