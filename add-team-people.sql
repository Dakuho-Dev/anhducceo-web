-- Lưu danh sách NGƯỜI cụ thể (Idea/Designer) được gán mỗi shop/tháng (JSON array tên)
ALTER TABLE team_month ADD COLUMN ideas TEXT;
ALTER TABLE team_month ADD COLUMN designers TEXT;
