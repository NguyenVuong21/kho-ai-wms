INSERT INTO users(username,full_name,password_hash,role)
SELECT u, n, crypt('123456',gen_salt('bf')), u FROM (VALUES ('admin','Quản trị hệ thống'),('manager','Quản lý kho'),
 ('storekeeper','Nhân viên thủ kho'),('purchaser','Nhân viên mua hàng')) v(u,n);
INSERT INTO suppliers(name,phone,email,address) VALUES ('Công ty Sữa Mẫu','0900000001','sua@example.com','Hà Nội'),
 ('Công ty Thực phẩm Mẫu','0900000002','thucpham@example.com','Bắc Ninh'),('Công ty Tiêu dùng Mẫu','0900000003','tieudung@example.com','Hải Phòng');
INSERT INTO locations SELECT z||'-'||lpad(i::text,2,'0'), z, 1000 FROM unnest(ARRAY['A','B','C']) z, generate_series(1,6) i;
INSERT INTO products(sku,name,category,unit,supplier_id,lead_time) VALUES
 ('SKU-001','Sữa tươi 1L','Sữa','hộp',1,5),('SKU-002','Mì gói thùng','Thực phẩm khô','thùng',2,7),
 ('SKU-003','Nước mắm 500ml','Gia vị','chai',2,4),('SKU-004','Nước giặt 3kg','Hóa mỹ phẩm','túi',3,10),
 ('SKU-005','Sữa chua lốc 4','Sữa','lốc',1,3);
INSERT INTO lots(product_id,location,expiry,qty) VALUES
 (1,'A-01',CURRENT_DATE+10,30),(1,'A-02',CURRENT_DATE+40,50),(2,'B-01',NULL,500),(3,'B-02',CURRENT_DATE+300,120),
 (4,'C-01',NULL,60),(5,'A-03',CURRENT_DATE+12,45),(5,'A-04',CURRENT_DATE-1,8);
INSERT INTO movements(lot_id,qty,kind) SELECT id,qty,'NHAP' FROM lots;
-- DỮ LIỆU MÔ PHỎNG (giả định): 800 ngày, tăng vào cuối tuần, 14 ngày trước Tết và 3 ngày trước lễ
SELECT setseed(0.42);
INSERT INTO demand_history
SELECT p.id, t.day, GREATEST(0, round(((6+p.id*2)
  * CASE WHEN extract(isodow FROM t.day)>=6 THEN 1.5 ELSE 1 END
  * CASE
      WHEN EXISTS(SELECT 1 FROM unnest(ARRAY['2024-02-10','2025-01-29','2026-02-17','2027-02-06']::date[]) tet
                  WHERE tet - t.day BETWEEN 0 AND 14) THEN (ARRAY[1.4,2.2,1.9,1.6,1.15])[p.id]
      WHEN to_char(t.day,'MM-DD') IN ('12-29','12-30','12-31','04-27','04-28','04-29','08-30','08-31','09-01') THEN 1.25
      ELSE 1 END + random()*6-3)::numeric))::int
FROM products p, (SELECT CURRENT_DATE-n AS day FROM generate_series(1,800) n) t;
