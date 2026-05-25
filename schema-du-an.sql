-- Bài 18 — Theo dõi dự án qua Google Sheet + AI (D1: abs-du-an)

CREATE TABLE IF NOT EXISTS session_du (
  token      TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limit_du (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ip         TEXT NOT NULL,
  action     TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Chỉ 1 dòng duy nhất (id = 1): ảnh chụp lần xem gần nhất để so sánh thay đổi.
CREATE TABLE IF NOT EXISTS snapshot (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  rows_json  TEXT NOT NULL,
  summary    TEXT,
  fetched_at TEXT NOT NULL
);
