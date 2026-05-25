-- Bài 19 — Nâng cấp CRM DAKUHO: tài khoản nhân viên + phân quyền
-- Chạy trên cùng database abs-crm (binding KH_DB) của Bài 13.
-- KHÔNG xóa bảng cũ (khach_hang, hoat_dong) — chỉ thêm phần tài khoản.

-- ─── Tài khoản nhân viên ──────────────────────────────────────────────────────
-- vai_tro: 'admin' (Sếp — xem & chỉnh hết) | 'nhanvien'
-- la_quan_ly: nhãn để dành, gắn 1 cho người Sếp muốn cho xem rộng hơn về sau
-- nhom: 1 trong 5 nhóm chức năng (admin có thể để trống)
-- trang_thai: 'cho_kich_hoat' (đã mời, chưa đặt mật khẩu) | 'hoat_dong' | 'khoa'
CREATE TABLE IF NOT EXISTS nhan_vien (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ho_ten TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  nhom TEXT NOT NULL DEFAULT '',
  vai_tro TEXT NOT NULL DEFAULT 'nhanvien',
  la_quan_ly INTEGER NOT NULL DEFAULT 0,
  mat_khau_hash TEXT,
  mat_khau_salt TEXT,
  trang_thai TEXT NOT NULL DEFAULT 'cho_kich_hoat',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_nv_email ON nhan_vien(email);
CREATE INDEX IF NOT EXISTS idx_nv_nhom ON nhan_vien(nhom);

-- ─── Token mời + đặt lại mật khẩu ─────────────────────────────────────────────
-- loai: 'moi' (link mời lần đầu) | 'reset' (quên mật khẩu)
-- Token random hex, hết hạn + dùng 1 lần (da_dung=1 sau khi xài)
CREATE TABLE IF NOT EXISTS loi_moi (
  token TEXT PRIMARY KEY,
  nhan_vien_id INTEGER NOT NULL,
  loai TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  da_dung INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (nhan_vien_id) REFERENCES nhan_vien(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lm_nv ON loi_moi(nhan_vien_id, loai);
CREATE INDEX IF NOT EXISTS idx_lm_expires ON loi_moi(expires_at);

-- ─── Gắn phiên đăng nhập với người dùng ───────────────────────────────────────
-- Bảng session đã có từ Bài 13 (token, expires_at, created_at).
-- Thêm cột nhan_vien_id để biết phiên này là của ai (Bài 13 chỉ có 1 mật khẩu chung).
ALTER TABLE session ADD COLUMN nhan_vien_id INTEGER;
