-- Bảng phiên đăng nhập RIÊNG cho Timeline (/chien-luoc) — tách khỏi Sổ khách hàng.
CREATE TABLE IF NOT EXISTS tl_session (
  token      TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tl_session_expires ON tl_session(expires_at);
