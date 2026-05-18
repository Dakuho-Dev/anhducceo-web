-- Bài 14 — Hệ thống duyệt chi 3 vai (DAKUHO)
-- Binding: DC_DB → abs-duyet-chi

CREATE TABLE IF NOT EXISTS de_nghi_chi (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ho_ten_nv TEXT NOT NULL,
    so_tien INTEGER NOT NULL,             -- VND, integer (tránh sai số float)
    nhom_chi TEXT NOT NULL,                -- 'quang-cao' | 'phan-mem' | 'sample' | 'van-hanh'
    mo_ta TEXT NOT NULL,
    tra_cho_ai TEXT NOT NULL,
    link_hoa_don TEXT,
    nguoi_xu_ly TEXT NOT NULL,             -- 'sep' (>= ngưỡng) | 'ke-toan' (< ngưỡng)
    trang_thai TEXT NOT NULL DEFAULT 'cho-duyet',
                                            -- cho-duyet | da-duyet | da-chi | tu-choi | het-han
    ly_do_tu_choi TEXT,                    -- 1 trong 4 preset hoặc null
    telegram_chat_id TEXT,                  -- chat_id của Sếp hoặc KT (để edit message)
    telegram_message_id INTEGER,            -- message_id để edit/cập nhật nút sau khi xử lý
    tao_luc TEXT NOT NULL DEFAULT (datetime('now')),
    duyet_luc TEXT,
    chi_luc TEXT
);

CREATE INDEX IF NOT EXISTS idx_dnc_trang_thai ON de_nghi_chi(trang_thai, tao_luc DESC);
CREATE INDEX IF NOT EXISTS idx_dnc_tao_luc ON de_nghi_chi(tao_luc DESC);

CREATE TABLE IF NOT EXISTS session_kt (
    token TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_kt_expires ON session_kt(expires_at);

CREATE TABLE IF NOT EXISTS rate_limit_dc (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_rl_dc_ip_action ON rate_limit_dc(ip, action, created_at);
