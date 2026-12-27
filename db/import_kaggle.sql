-- Nạp train.csv (date,store,item,sales) của Kaggle cho cửa hàng 1, item 1..5 -> SKU-001..005.
-- Ngày được dịch để dữ liệu kết thúc vào hôm qua (chỉ phục vụ demo). Đánh giá mô hình dùng file gốc với evaluate.py.
-- psql -d wms -f db/import_kaggle.sql   (đặt train.csv ở thư mục đang đứng)
\set ON_ERROR_STOP on
CREATE TEMP TABLE k(date date, store int, item int, sales int);
\copy k FROM 'train.csv' WITH (FORMAT csv, HEADER true)
BEGIN;
DELETE FROM demand_history;
INSERT INTO demand_history SELECT p.id, k.date + (CURRENT_DATE-1-(SELECT max(date) FROM k)), k.sales
FROM k JOIN products p ON p.sku = 'SKU-'||lpad(k.item::text,3,'0') WHERE k.store=1;
COMMIT;
