-- Gộp Fall/Autumn Decor (id=17) + Halloween (id=18) thành 1 chủ đề.
-- Giữ id=18 làm chủ đề gộp; cửa sổ lên hàng 21/06 -> 31/08. Xoá id=17.
UPDATE timeline
SET ten='Fall / Autumn / Halloween',
    load_date='2026-06-21',
    peak_date='2026-08-31',
    erank='T9-10',
    tactic='Gop Fall + Halloween (cung cua so len hang 21/06-31/08). Mo lon H2: Halloween vol 52K + Fall 23K. Cua vao: halloween headpiece (KD 18), fall wreath (KD 56).'
WHERE id=18;
DELETE FROM timeline WHERE id=17;
