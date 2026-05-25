-- Bài 19 Giai đoạn 3 — mail trạng thái + báo động
-- Chạy 1 lần.

-- Mốc hạn ship (để báo động "đơn sắp trễ ship"). Dạng ngày 'YYYY-MM-DD', để trống nếu không dùng.
ALTER TABLE khach_hang ADD COLUMN han_ship TEXT;

-- Cài đặt chung kiểu key/value (vd: bật/tắt mail tự động)
CREATE TABLE IF NOT EXISTS cai_dat (
  khoa TEXT PRIMARY KEY,
  gia_tri TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Mặc định bật mail tự động báo khách
INSERT OR IGNORE INTO cai_dat (khoa, gia_tri) VALUES ('mail_auto', '1');

-- Chống bắn trùng 1 báo động cho cùng 1 đơn nhiều lần trong ngày
CREATE TABLE IF NOT EXISTS canh_bao_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  khach_hang_id INTEGER NOT NULL,
  loai TEXT NOT NULL,
  ngay TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cb_unique ON canh_bao_log(khach_hang_id, loai, ngay);
