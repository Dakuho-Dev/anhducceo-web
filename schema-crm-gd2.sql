-- Bài 19 Giai đoạn 2 — Biến khach_hang thành "đơn/khách" có pipeline + người phụ trách
-- Chạy 1 lần. (ALTER TABLE không có IF NOT EXISTS — chạy lại sẽ báo trùng cột, bỏ qua được.)

ALTER TABLE khach_hang ADD COLUMN gia_tri INTEGER NOT NULL DEFAULT 0;          -- giá trị đơn (VND, số nguyên)
ALTER TABLE khach_hang ADD COLUMN nguoi_phu_trach_id INTEGER;                  -- nhân viên phụ trách
ALTER TABLE khach_hang ADD COLUMN nhom_phu_trach TEXT NOT NULL DEFAULT '';     -- nhóm phụ trách (dùng cho bộ lọc "việc của nhóm tôi")
ALTER TABLE khach_hang ADD COLUMN shop TEXT NOT NULL DEFAULT '';               -- shop Etsy của đơn
ALTER TABLE khach_hang ADD COLUMN can_custom INTEGER NOT NULL DEFAULT 0;       -- 1 = đơn cần thiết kế/custom
ALTER TABLE khach_hang ADD COLUMN ma_don TEXT NOT NULL DEFAULT '';             -- mã đơn Etsy (để đối chiếu + lọc trùng)
ALTER TABLE khach_hang ADD COLUMN quoc_gia TEXT NOT NULL DEFAULT '';           -- quốc gia người mua
ALTER TABLE khach_hang ADD COLUMN last_activity_at TEXT;                       -- mốc hoạt động cuối (cho báo động GĐ3)

CREATE INDEX IF NOT EXISTS idx_kh_nhom_pt ON khach_hang(nhom_phu_trach);
CREATE INDEX IF NOT EXISTS idx_kh_nguoi_pt ON khach_hang(nguoi_phu_trach_id);
CREATE INDEX IF NOT EXISTS idx_kh_ma_don ON khach_hang(ma_don);

-- Luật chia đơn tự động (Sếp tự cấu hình ở GĐ2-C)
-- truong: shop | quoc_gia | can_custom | gia_tri | nguon
-- toan_tu: '=' | 'contains' | '>=' | '<='
-- ket quả: gán nhóm và/hoặc nhân viên cụ thể
-- thu_tu: nhỏ chạy trước; rule đầu tiên khớp sẽ áp dụng
CREATE TABLE IF NOT EXISTS phan_cong_rule (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ten TEXT NOT NULL DEFAULT '',
  truong TEXT NOT NULL,
  toan_tu TEXT NOT NULL,
  gia_tri_dk TEXT NOT NULL DEFAULT '',
  gan_nhom TEXT NOT NULL DEFAULT '',
  gan_nguoi_id INTEGER,
  thu_tu INTEGER NOT NULL DEFAULT 100,
  bat INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rule_thutu ON phan_cong_rule(bat, thu_tu);
