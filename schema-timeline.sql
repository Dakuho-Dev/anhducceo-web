-- Timeline chiến lược DAKUHO (trang /chien-luoc, có đăng nhập)
-- Lưu trong DB abs-crm (KH_DB) để tái dùng bảng session + login sẵn có.

CREATE TABLE IF NOT EXISTS timeline (
  id         INTEGER PRIMARY KEY,
  ten        TEXT NOT NULL,
  load_date  TEXT NOT NULL,   -- YYYY-MM-DD: bắt đầu lên hàng
  peak_date  TEXT NOT NULL,   -- YYYY-MM-DD: dừng lên hàng = peak bắt đầu
  sell_end   TEXT NOT NULL,   -- YYYY-MM-DD: kết thúc mùa bán (xấp xỉ peak thật)
  shops      TEXT NOT NULL,   -- JSON array, vd ["TheQuartzStoneShop","ThHGift"]
  erank      TEXT,            -- tháng peak theo eRank
  tactic     TEXT NOT NULL DEFAULT '',
  thu_tu     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_timeline_thutu ON timeline(thu_tu);

-- Seed 21 chủ đề (INSERT OR IGNORE: chạy lại không ghi đè dữ liệu đã sửa)
INSERT OR IGNORE INTO timeline (id,ten,load_date,peak_date,sell_end,shops,erank,tactic,thu_tu) VALUES
(1,'100th Day of School','2025-11-04','2026-01-04','2026-02-10','["HandCraftedbyHelenn"]','T1','Niche nhỏ (vol ~193). Chỉ làm vài listing đón sóng.',1),
(2,'Valentine','2025-11-05','2026-01-05','2026-02-14','["tranhuynhduc","Herewehavepp"]','T1','Vol lớn 15.597 nhưng KD cao. Vào bằng valentine shirt/png (KD 85-88).',2),
(3,'St. Patrick''s Day','2025-12-07','2026-02-07','2026-03-17','["Macievision"]','T1-2','Mùa cực gọn. Cửa dễ: patricks handprint (KD 44).',3),
(4,'Easter','2025-12-15','2026-02-15','2026-04-05','["Herewehavepp"]','T3','Lễ động (5/4/2026). Vào bằng easter basket (KD 76).',4),
(5,'Sport Q1 (Baseball/Softball)','2025-12-20','2026-02-20','2026-04-30','["TheQuartzStoneShop","ThHGift"]','T3-4','HT: RunUpTo. Softball blanket (KD 21), baseball jersey (KD 53).',5),
(6,'Nurses Week','2026-01-07','2026-03-07','2026-05-12','["Macievision"]','T4-5','eRank vol nhỏ nhưng bán tốt thực tế. nurses week games (KD 20).',6),
(7,'Lab Week','2026-01-15','2026-03-15','2026-04-30','["Macievision","VnArtStoreBoutique"]','T3-4','eRank vol ti hon NHUNG la ma ban chay so 1 thuc te. Bao ve va nhan rong.',7),
(8,'Graduation','2026-01-21','2026-03-21','2026-05-31','["HandCraftedbyHelenn","Macievision","VnArtStoreBoutique"]','T4','Tru Q2. graduation stole (KD 15!), lei (KD 23).',8),
(9,'Mother''s Day','2026-02-05','2026-04-05','2026-05-10','["tranhuynhduc","Herewehavepp","ThHGift"]','T4','HT: RunUpTo. Dinh doanh thu nam. Birth Month Flower ban manh.',9),
(10,'Teacher Appreciation','2026-02-05','2026-04-05','2026-05-08','["HandCraftedbyHelenn","VnArtStoreBoutique"]','T5','handprint (KD 32). Di cung cum Graduation/Mother''s.',10),
(11,'Father''s Day','2026-03-15','2026-05-15','2026-06-21','["TheQuartzStoneShop","tranhuynhduc","Herewehavepp","ThHGift"]','T5-6','HT: RunUpTo. fathers day card (KD 72). Dad/Sport block.',11),
(12,'Summer / 4th of July (250th)','2026-04-01','2026-06-01','2026-07-04','["TheQuartzStoneShop"]','T6','Cua so DA DONG (01/06). 250th cho 2026 da tre.',12),
(13,'Back to School','2026-04-23','2026-06-23','2026-08-31','["HandCraftedbyHelenn","VnArtStoreBoutique"]','T7','HT: Macievision. KD cao - can long-tail.',13),
(14,'Wedding Gift','2026-05-15','2026-07-15','2026-09-30','["Herewehavepp"]','T9','GAP! Cua so dong 15/07. Phao H2 cua Herewehavepp. wedding planner (KD 43).',14),
(15,'Sport Q3 (Football/Soccer)','2026-06-05','2026-08-05','2026-09-30','["ThHGift"]','T8','Vua mo - RA MAT ThHGift. Copy Football/Soccer Dad block cua RunUpTo. HT: RunUpTo.',15),
(16,'Baptism','2026-06-21','2026-08-21','2026-09-30','["Herewehavepp"]','T9','Canh tranh thap, ban quanh nam. baptism favors (KD 67).',16),
(17,'Fall / Autumn Decor','2026-06-21','2026-08-21','2026-10-31','["TheQuartzStoneShop"]','T9','HT: tranhuynhduc. Mo lon (vol 23K). fall wreath (KD 56).',17),
(18,'Halloween','2026-06-30','2026-08-31','2026-10-31','["Macievision","TheQuartzStoneShop"]','T10','HT: tranhuynhduc. MO LON NHAT H2 (vol 52K). halloween headpiece (KD 18!).',18),
(19,'Thanksgiving','2026-08-07','2026-10-07','2026-11-26','["tranhuynhduc","Herewehavepp","TheQuartzStoneShop"]','T11','HT: Macievision, HandCrafted, VnArt, ThHGift. thanksgiving games (KD 80).',19),
(20,'Christmas (Teacher/Nurse)','2026-08-07','2026-10-07','2026-12-25','["HandCraftedbyHelenn","VnArtStoreBoutique"]','T11','HT: Macievision. Qua giao vien/y te dip Noel.',20),
(21,'Christmas (Ornament)','2026-09-03','2026-11-03','2026-12-25','["tranhuynhduc","Herewehavepp","TheQuartzStoneShop","ThHGift"]','T11','Mua dai nhat, vol 42K. Len som 03/09.',21);
