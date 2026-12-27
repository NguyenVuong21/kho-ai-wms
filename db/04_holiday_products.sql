-- Sản phẩm dịp lễ. Chạy lại nhiều lần không bị trùng. Lịch sử bán và tồn kho là DỮ LIỆU MÔ PHỎNG.
SET client_encoding = 'UTF8';
BEGIN;
INSERT INTO suppliers(name)
SELECT v FROM unnest(ARRAY['Công ty Thực phẩm Mẫu','Công ty Quà tặng Mẫu','Công ty Bánh kẹo Mẫu','Công ty Đồ uống Mẫu']) v
WHERE NOT EXISTS (SELECT 1 FROM suppliers s WHERE s.name = v);

CREATE TEMP TABLE h(sku text, name text, category text, unit text, supplier text, lead_time int, z numeric,
  stock int, shelf_days int, loc text, base numeric, tet numeric, trungthu numeric, le numeric) ON COMMIT DROP;
INSERT INTO h VALUES
 ('SKU-006','Hộp quà Tết cao cấp','Quà Tết','hộp','Công ty Quà tặng Mẫu',10,1.65, 40,NULL,'D-01', 2, 12,1,1),
 ('SKU-007','Giỏ quà Tết đoàn viên','Quà Tết','giỏ','Công ty Quà tặng Mẫu',10,1.65, 30,NULL,'D-02', 1, 15,1,1),
 ('SKU-008','Bánh chưng xanh 1kg','Thực phẩm lễ','cái','Công ty Thực phẩm Mẫu',3,1.96, 20,10,'D-03', 3, 8,1,1),
 ('SKU-009','Mứt Tết thập cẩm 500g','Bánh kẹo','hộp','Công ty Bánh kẹo Mẫu',7,1.65, 60,180,'D-04', 3, 7,1,1),
 ('SKU-010','Bia lon Tết thùng 24','Đồ uống','thùng','Công ty Đồ uống Mẫu',5,1.65, 150,270,'D-05', 12, 2.5,1,1.5),
 ('SKU-011','Nước ngọt lễ thùng 24','Đồ uống','thùng','Công ty Đồ uống Mẫu',5,1.65, 150,270,'D-06', 10, 2,1.2,1.6),
 ('SKU-012','Set đồ uống dã ngoại','Đồ uống','lốc','Công ty Đồ uống Mẫu',4,1.65, 60,180,'D-07', 6, 1.1,1,2.2),
 ('SKU-013','Bánh trung thu hộp 4','Bánh kẹo','hộp','Công ty Bánh kẹo Mẫu',7,1.65, 10,60,'D-08', 1, 1,15,1),
 ('SKU-014','Bộ bao lì xì 50 chiếc','Trang trí lễ','tệp','Công ty Quà tặng Mẫu',6,1.28, 80,NULL,'D-09', 2, 10,1,1);

INSERT INTO products(sku,name,category,unit,supplier_id,lead_time,z)
SELECT h.sku,h.name,h.category,h.unit,(SELECT min(id) FROM suppliers s WHERE s.name=h.supplier),h.lead_time,h.z FROM h
ON CONFLICT (sku) DO UPDATE SET name=excluded.name, category=excluded.category, unit=excluded.unit,
  supplier_id=excluded.supplier_id, lead_time=excluded.lead_time, z=excluded.z;

INSERT INTO locations SELECT loc,'D',1000 FROM h ON CONFLICT (code) DO NOTHING;

WITH moi AS (
  INSERT INTO lots(product_id,location,expiry,qty)
  SELECT p.id,h.loc,CURRENT_DATE+h.shelf_days,h.stock FROM h JOIN products p USING(sku)
  WHERE NOT EXISTS (SELECT 1 FROM lots l WHERE l.product_id=p.id)
  RETURNING id,qty)
INSERT INTO movements(lot_id,qty,kind) SELECT id,qty,'NHAP' FROM moi;

SELECT setseed(0.7);
INSERT INTO demand_history
SELECT p.id, t.day, GREATEST(0, round(h.base
  * CASE WHEN extract(isodow FROM t.day)>=6 THEN 1.4 ELSE 1 END
  * CASE
      WHEN EXISTS(SELECT 1 FROM unnest(ARRAY['2025-01-29','2026-02-17','2027-02-06']::date[]) d WHERE d-t.day BETWEEN 0 AND 14) THEN h.tet
      WHEN EXISTS(SELECT 1 FROM unnest(ARRAY['2024-09-17','2025-10-06','2026-09-25','2027-09-15']::date[]) d WHERE d-t.day BETWEEN 0 AND 20) THEN h.trungthu
      WHEN to_char(t.day,'MM-DD') IN ('04-27','04-28','04-29','04-30','08-30','08-31','09-01','09-02') THEN h.le
      ELSE 1 END
  * (0.7 + random()*0.6)::numeric))::int
FROM h JOIN products p USING(sku), (SELECT CURRENT_DATE-n AS day FROM generate_series(1,800) n) t
ON CONFLICT (product_id,day) DO NOTHING;
COMMIT;
SELECT sku, name, on_hand FROM stock ORDER BY sku;
