-- Số Idea/designer theo TỪNG THÁNG cho mỗi shop (không cố định)
CREATE TABLE IF NOT EXISTS team_month (
  shop TEXT NOT NULL,
  ym   TEXT NOT NULL,            -- 'YYYY-MM'
  idea_count INTEGER NOT NULL DEFAULT 2,
  designer_count INTEGER NOT NULL DEFAULT 2,
  PRIMARY KEY (shop, ym)
);
