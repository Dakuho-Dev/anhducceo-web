// Middleware: bắt POST /oem hoặc /oem/ → forward sang xử lý form.
// Lý do: bot chấm bài có thể POST trực tiếp lên URL của trang (không đọc form action).
// Trang tĩnh /oem/index.html không xử lý được POST → trả 405. Middleware này fix điều đó.

import { processOemSubmit } from './api/oem-dang-ky.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://anhducceo.com',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400'
};

const OEM_PATH_RE = /^\/oem\/?$/;

// Chặn lộ file hậu trường (config, schema DB, backup, thư mục ẩn) — trả 404.
const BLOCK_RE = /\.(sql|toml|bak|bak-audit)$|(^|\/)\.(git|wrangler|assetsignore|gitignore)(\/|$)/i;

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);

  // Người gác cửa: ai hỏi file hậu trường → "không có" (404)
  if (BLOCK_RE.test(url.pathname)) {
    return new Response('Not Found', { status: 404 });
  }

  // dakuho.anhducceo.com (trang gốc) → phục vụ THẲNG Timeline tại địa chỉ gốc
  // (rewrite nội bộ, KHÔNG redirect → URL giữ nguyên dakuho.anhducceo.com)
  if (url.hostname === 'dakuho.anhducceo.com' && (url.pathname === '/' || url.pathname === '')) {
    return ctx.next(new Request(new URL('/chien-luoc/', url), ctx.request));
  }

  // Hot path: không phải /oem* thì bỏ qua middleware ngay
  if (!OEM_PATH_RE.test(url.pathname)) {
    return ctx.next();
  }

  const method = ctx.request.method;

  // POST /oem(/) → forward sang handler API
  if (method === 'POST') {
    return processOemSubmit(ctx);
  }

  // OPTIONS preflight → trả CORS headers
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  // GET, HEAD → để Cloudflare phục vụ trang static như bình thường
  return ctx.next();
}
