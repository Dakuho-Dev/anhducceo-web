-- Bài 16 — Khu Góp ý (AI phỏng vấn nhân viên về kế hoạch kinh doanh)
-- Database: abs-gop-y (binding GY_DB)

-- Kế hoạch CEO muốn lấy ý kiến
CREATE TABLE IF NOT EXISTS ke_hoach (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tieu_de TEXT NOT NULL,
  noi_dung TEXT NOT NULL,            -- nội dung kế hoạch CEO dán vào
  muc_tieu TEXT NOT NULL,            -- điều CEO muốn AI đào ra từ team
  trang_thai TEXT NOT NULL DEFAULT 'dang-mo',   -- dang-mo | da-tong-hop
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Mỗi lời mời = 1 nhân viên được phỏng vấn (token = link riêng bí mật)
CREATE TABLE IF NOT EXISTS loi_moi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ke_hoach_id INTEGER NOT NULL,
  ten TEXT NOT NULL,
  email TEXT NOT NULL,
  vai_tro TEXT DEFAULT '',
  token TEXT NOT NULL UNIQUE,
  trang_thai TEXT NOT NULL DEFAULT 'chua-mo',   -- chua-mo | dang-tra-loi | xong
  so_luot INTEGER NOT NULL DEFAULT 0,           -- số lượt nhân viên đã trả lời
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_loi_moi_ke_hoach ON loi_moi(ke_hoach_id);

-- Từng câu trong đoạn chat phỏng vấn
CREATE TABLE IF NOT EXISTS tin_nhan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loi_moi_id INTEGER NOT NULL,
  vai_tro TEXT NOT NULL,             -- 'ai' | 'nguoi'
  noi_dung TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tin_nhan_loi_moi ON tin_nhan(loi_moi_id);

-- Bản tổng hợp insight AI tạo khi đủ nhân viên trả lời
CREATE TABLE IF NOT EXISTS tong_hop (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ke_hoach_id INTEGER NOT NULL,
  noi_dung TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Phiên đăng nhập admin (cookie session, KHÔNG lưu mật khẩu)
CREATE TABLE IF NOT EXISTS session_gy (
  token TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

-- Chống dội (rate limit) cho login + chat
CREATE TABLE IF NOT EXISTS rate_limit_gy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rl_gy ON rate_limit_gy(ip, action, created_at);
