-- KPI listing: target/shop mỗi chủ đề (mặc định 200) + bảng nhân sự mỗi shop
ALTER TABLE timeline ADD COLUMN target_listings INTEGER DEFAULT 200;
UPDATE timeline SET target_listings=200 WHERE target_listings IS NULL;

CREATE TABLE IF NOT EXISTS shop_team (
  shop TEXT PRIMARY KEY,
  idea_count INTEGER NOT NULL DEFAULT 2,
  designer_count INTEGER NOT NULL DEFAULT 2
);
INSERT OR IGNORE INTO shop_team (shop, idea_count, designer_count) VALUES
('Macievision',2,2),('VnArtStoreBoutique',2,2),('HandCraftedbyHelenn',2,2),('tranhuynhduc',2,2),
('TheQuartzStoneShop',2,2),('ThHGift',2,2),('RunUpTo',1,1),('Herewehavepp',2,2);
