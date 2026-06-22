-- 5 dịp chuẩn bị mùa 2027 (lên hàng sớm T11-T12/2026)
INSERT INTO timeline (id, ten, load_date, peak_date, sell_end, shops, erank, tactic, target_listings, thu_tu) VALUES
 (22,'100th Day of School 2027','2026-11-04','2027-01-04','2027-02-10','["HandCraftedbyHelenn"]','T1','Chuan bi mua 2027 - len hang som tu T11/2026.',110,0),
 (23,'Valentine 2027','2026-11-05','2027-01-05','2027-02-14','["tranhuynhduc","Herewehavepp"]','T1','Chuan bi mua 2027 - len hang som tu T11/2026.',110,0),
 (24,'St. Patrick''s Day 2027','2026-12-07','2027-02-07','2027-03-17','["Macievision"]','T1-2','Chuan bi mua 2027 - len hang som tu T12/2026.',110,0),
 (25,'Easter 2027','2026-12-15','2027-02-15','2027-04-05','["Herewehavepp"]','T3','Chuan bi mua 2027 - len hang som tu T12/2026.',110,0),
 (26,'Sport Q1 2027 (Baseball/Softball)','2026-12-20','2027-02-20','2027-04-30','["TheQuartzStoneShop","ThHGift"]','T3-4','Chuan bi mua 2027 - len hang som tu T12/2026.',110,0);

-- Gán lại T12/2026: chuyển sang prep mùa 2027 (Designer-driven, moi Designer = 90)
DELETE FROM team_month WHERE ym='2026-12';
INSERT INTO team_month (shop, ym, ideas, designers, idea_count, designer_count) VALUES
 ('Macievision','2026-12','{"Phương":45}','{"Trang":45}',1,1),
 ('TheQuartzStoneShop','2026-12','{"Phương":45}','{"Trang":45}',1,1),
 ('HandCraftedbyHelenn','2026-12','{"Uyên":45}','{"Huyên":45}',1,1),
 ('tranhuynhduc','2026-12','{"Uyên":135}','{"Huyên":45,"Nga":90}',1,2),
 ('ThHGift','2026-12','{"Hà":180}','{"Chính":90,"Ngọc":90}',1,2),
 ('Herewehavepp','2026-12','{"Popai":90}','{"Duy":90}',1,1);
