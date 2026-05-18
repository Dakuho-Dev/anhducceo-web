// GET /api/kh-export
// Trả file CSV (UTF-8 BOM cho Excel) gồm toàn bộ khách hàng (cần auth)

import { requireAuth, unauthorized } from '../_lib.js';

function csvEscape(s) {
  if (s == null) return '';
  const str = String(s);
  if (/[",\r\n]/.test(str)) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

export async function onRequestGet({ request, env }) {
  if (!(await requireAuth(request, env))) return unauthorized();

  const { results } = await env.KH_DB.prepare(
    `SELECT id, ho_ten, email, dien_thoai, trang_thai, ghi_chu, nguon, created_at, updated_at
     FROM khach_hang
     ORDER BY created_at DESC`
  ).all();

  const rows = results || [];

  const header = ['ID', 'Họ tên', 'Email', 'Số điện thoại', 'Trạng thái', 'Ghi chú', 'Nguồn', 'Ngày đăng ký', 'Cập nhật'];
  const lines = [header.map(csvEscape).join(',')];

  for (const r of rows) {
    lines.push([
      r.id, r.ho_ten, r.email, r.dien_thoai, r.trang_thai,
      r.ghi_chu, r.nguon, r.created_at, r.updated_at
    ].map(csvEscape).join(','));
  }

  // BOM cho Excel mở UTF-8 tiếng Việt không bị lỗi font
  const csv = '﻿' + lines.join('\r\n');

  const today = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="dakuho-khach-hang-${today}.csv"`,
      'Cache-Control': 'no-store'
    }
  });
}
