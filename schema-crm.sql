-- Sổ khách hàng DAKUHO OEM Baby Sweater (Bài 13)
-- Mini CRM: lưu lead từ trang /oem + ghi chú hoạt động

CREATE TABLE IF NOT EXISTS khach_hang (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ho_ten TEXT NOT NULL,
  email TEXT NOT NULL,
  dien_thoai TEXT NOT NULL,
  trang_thai TEXT NOT NULL DEFAULT 'Mới',
  ghi_chu TEXT NOT NULL DEFAULT '',
  nguon TEXT NOT NULL DEFAULT 'oem-landing',
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_kh_created ON khach_hang(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kh_trang_thai ON khach_hang(trang_thai);
CREATE INDEX IF NOT EXISTS idx_kh_email ON khach_hang(email);

-- Timeline hoạt động: mỗi lần Sếp gọi/gặp/gửi mail khách → 1 dòng ở đây
CREATE TABLE IF NOT EXISTS hoat_dong (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  khach_hang_id INTEGER NOT NULL,
  loai TEXT NOT NULL,
  noi_dung TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (khach_hang_id) REFERENCES khach_hang(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_hd_kh ON hoat_dong(khach_hang_id, created_at DESC);

-- Session token cho Sếp đăng nhập sổ khách hàng (KHÔNG dùng password làm cookie)
CREATE TABLE IF NOT EXISTS session (
  token TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_session_expires ON session(expires_at);

-- Rate limit: chống bot spam form đăng ký + brute-force login
CREATE TABLE IF NOT EXISTS rate_limit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rl_ip_action ON rate_limit(ip, action, created_at);
