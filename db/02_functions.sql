CREATE OR REPLACE VIEW stock AS
SELECT p.id, p.sku, p.name, p.category, p.unit, p.lead_time, p.active,
  COALESCE((SELECT sum(qty) FROM lots WHERE product_id=p.id AND (expiry IS NULL OR expiry>=CURRENT_DATE)),0)::int AS on_hand,
  COALESCE((SELECT sum(qty) FROM purchase_orders WHERE product_id=p.id AND status='APPROVED'),0)::int AS incoming,
  COALESCE((SELECT sum(qty) FROM outbound_orders WHERE product_id=p.id AND status='RESERVED'),0)::int AS reserved
FROM products p;

CREATE OR REPLACE FUNCTION reserve_order(p_product int, p_customer text, p_qty int) RETURNS int LANGUAGE plpgsql AS $$
DECLARE s stock; new_id int;
BEGIN
  IF p_qty IS NULL OR p_qty<=0 THEN RAISE EXCEPTION 'Số lượng phải > 0'; END IF;
  PERFORM 1 FROM products WHERE id=p_product AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SKU không tồn tại hoặc đã ngừng kinh doanh'; END IF;
  SELECT * INTO s FROM stock WHERE id=p_product;
  IF p_qty > s.on_hand - s.reserved THEN RAISE EXCEPTION 'Không đủ hàng (còn có thể giữ %)', s.on_hand-s.reserved; END IF;
  INSERT INTO outbound_orders(product_id,customer,qty) VALUES(p_product,p_customer,p_qty) RETURNING id INTO new_id;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION ship_order(p_order int, p_user int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE o outbound_orders; l record; remain int; take int;
BEGIN
  SELECT * INTO o FROM outbound_orders WHERE id=p_order AND status='RESERVED' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Đơn không ở trạng thái Đã giữ chỗ'; END IF;
  PERFORM 1 FROM products WHERE id=o.product_id FOR UPDATE;
  remain := o.qty;
  FOR l IN SELECT id,qty FROM lots WHERE product_id=o.product_id AND qty>0 AND (expiry IS NULL OR expiry>=CURRENT_DATE)
           ORDER BY expiry NULLS LAST, received_at, id FOR UPDATE LOOP
    take := LEAST(l.qty, remain);
    UPDATE lots SET qty=qty-take WHERE id=l.id;
    INSERT INTO movements(lot_id,qty,kind,user_id) VALUES(l.id,-take,'XUAT',p_user);
    remain := remain-take;
    EXIT WHEN remain=0;
  END LOOP;
  IF remain>0 THEN RAISE EXCEPTION 'Không đủ tồn kho (thiếu %)', remain; END IF;
  UPDATE outbound_orders SET status='SHIPPED' WHERE id=p_order;
  INSERT INTO demand_history VALUES(o.product_id,CURRENT_DATE,o.qty)
  ON CONFLICT (product_id,day) DO UPDATE SET qty=demand_history.qty+excluded.qty;
END $$;

CREATE OR REPLACE FUNCTION cancel_order(p_order int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE outbound_orders SET status='CANCELLED' WHERE id=p_order AND status='RESERVED';
  IF NOT FOUND THEN RAISE EXCEPTION 'Đơn không thể hủy'; END IF;
END $$;

CREATE OR REPLACE FUNCTION approve_po(p_id int, p_qty int, p_user int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_qty IS NULL OR p_qty<=0 THEN RAISE EXCEPTION 'Số lượng duyệt phải > 0'; END IF;
  UPDATE purchase_orders SET status='APPROVED', qty=p_qty, approved_by=p_user WHERE id=p_id AND status='PENDING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Phiếu không ở trạng thái Chờ duyệt'; END IF;
END $$;

CREATE OR REPLACE FUNCTION reject_po(p_id int, p_user int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE purchase_orders SET status='REJECTED', approved_by=p_user WHERE id=p_id AND status='PENDING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Phiếu không ở trạng thái Chờ duyệt'; END IF;
END $$;

CREATE OR REPLACE FUNCTION receive_stock(
  p_product int, p_location text, p_expiry date, p_qty int, p_user int,
  p_allow_inactive boolean DEFAULT false
)
RETURNS int LANGUAGE plpgsql AS $$
DECLARE new_id int; cap int; used int;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN RAISE EXCEPTION 'Số lượng phải > 0'; END IF;
  IF p_expiry < CURRENT_DATE THEN RAISE EXCEPTION 'Không nhập hàng đã hết hạn'; END IF;
  PERFORM 1 FROM products WHERE id = p_product AND (active OR p_allow_inactive);
  IF NOT FOUND THEN RAISE EXCEPTION 'SKU không tồn tại hoặc đã ngừng kinh doanh'; END IF;
  SELECT capacity INTO cap FROM locations WHERE code = p_location FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vị trí % không tồn tại', p_location; END IF;
  SELECT COALESCE(sum(qty), 0) INTO used FROM lots WHERE location = p_location;
  IF used + p_qty > cap THEN RAISE EXCEPTION 'Vị trí % chỉ còn chỗ cho % đơn vị', p_location, cap - used; END IF;
  INSERT INTO lots(product_id, location, expiry, qty) VALUES(p_product, p_location, p_expiry, p_qty) RETURNING id INTO new_id;
  INSERT INTO movements(lot_id, qty, kind, user_id) VALUES(new_id, p_qty, 'NHAP', p_user);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION start_stocktake(p_zone text, p_user int) RETURNS int LANGUAGE plpgsql AS $$
DECLARE new_id int;
BEGIN
  IF EXISTS(SELECT 1 FROM stocktakes WHERE status = 'COUNTING') THEN
    RAISE EXCEPTION 'Đang có đợt kiểm kê chưa hoàn tất';
  END IF;
  INSERT INTO stocktakes(created_by) VALUES(p_user) RETURNING id INTO new_id;
  INSERT INTO stocktake_lines(stocktake_id, lot_id, system_qty)
  SELECT new_id, l.id, l.qty FROM lots l JOIN locations c ON c.code = l.location
  WHERE l.qty > 0 AND (NULLIF(p_zone, '') IS NULL OR c.zone = p_zone);
  IF NOT FOUND THEN RAISE EXCEPTION 'Khu vực không có hàng để kiểm'; END IF;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION count_line(p_line int, p_qty int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_qty IS NULL OR p_qty < 0 THEN RAISE EXCEPTION 'Số lượng thực đếm phải >= 0'; END IF;
  UPDATE stocktake_lines x SET counted_qty = p_qty FROM stocktakes s
  WHERE x.id = p_line AND s.id = x.stocktake_id AND s.status = 'COUNTING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Đợt kiểm kê đã đóng'; END IF;
END $$;

CREATE OR REPLACE FUNCTION approve_stocktake(p_id int, p_user int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; v_cur int;
BEGIN
  UPDATE stocktakes SET status = 'APPROVED', approved_by = p_user WHERE id = p_id AND status = 'COUNTING';
  IF NOT FOUND THEN RAISE EXCEPTION 'Đợt kiểm kê đã đóng'; END IF;
  IF EXISTS(SELECT 1 FROM stocktake_lines WHERE stocktake_id = p_id AND counted_qty IS NULL) THEN
    RAISE EXCEPTION 'Còn dòng chưa nhập số đếm';
  END IF;
  FOR r IN SELECT lot_id, counted_qty - system_qty AS diff
           FROM stocktake_lines WHERE stocktake_id = p_id AND counted_qty <> system_qty
           ORDER BY lot_id LOOP
    SELECT qty INTO v_cur FROM lots WHERE id = r.lot_id FOR UPDATE;
    IF v_cur + r.diff < 0 THEN
      RAISE EXCEPTION 'Tồn kho lô #% đã thay đổi (hiện còn %), không thể điều chỉnh %', r.lot_id, v_cur, r.diff;
    END IF;
    UPDATE lots SET qty = v_cur + r.diff WHERE id = r.lot_id;
    INSERT INTO movements(lot_id, qty, kind, user_id) VALUES(r.lot_id, r.diff, 'KIEMKE', p_user);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION run_auto_po(p_product int, forecast numeric[], sigma numeric, horizon int, p_model text)
RETURNS TABLE(ss numeric, rop numeric, available int, q_order int, po_id int) LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE p products; s stock; v_d numeric; v_ss numeric; v_rop numeric; v_av int; v_q int; v_po int;
BEGIN
  SELECT * INTO p FROM products WHERE id = p_product AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SKU không tồn tại hoặc đã ngừng kinh doanh'; END IF;
  IF horizon NOT IN (7, 14, 30) THEN RAISE EXCEPTION 'T phải là 7, 14 hoặc 30'; END IF;
  IF sigma IS NULL OR sigma < 0 THEN RAISE EXCEPTION 'Độ lệch chuẩn σ phải >= 0'; END IF;
  IF cardinality(forecast) < GREATEST(horizon, p.lead_time) THEN RAISE EXCEPTION 'Dự báo không đủ số ngày'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(forecast) x WHERE x IS NULL OR x < 0) THEN
    RAISE EXCEPTION 'Giá trị dự báo không được âm hoặc rỗng';
  END IF;
  SELECT * INTO s FROM stock WHERE id = p_product;
  v_av := s.on_hand + s.incoming - s.reserved;
  v_ss := p.z * sigma * sqrt(p.lead_time);
  v_rop := (SELECT sum(x) FROM unnest(forecast[1:p.lead_time]) x) + v_ss;
  v_d := (SELECT sum(x) FROM unnest(forecast[1:horizon]) x);
  v_q := GREATEST(0, ceil(v_d + v_ss - v_av))::int;
  INSERT INTO forecasts(product_id, model, horizon, demand_horizon, sigma, ss, rop, created_at)
  VALUES(p_product, p_model, horizon, v_d, sigma, v_ss, v_rop, now())
  ON CONFLICT (product_id) DO UPDATE SET model = excluded.model, horizon = excluded.horizon,
    demand_horizon = excluded.demand_horizon, sigma = excluded.sigma, ss = excluded.ss, rop = excluded.rop, created_at = now();
  IF v_av <= v_rop AND v_q > 0 THEN
    INSERT INTO purchase_orders(product_id, qty, suggested_qty, ss, rop, horizon, model)
    VALUES(p_product, v_q, v_q, v_ss, v_rop, horizon, p_model)
    ON CONFLICT (product_id) WHERE status = 'PENDING' DO NOTHING RETURNING id INTO v_po;
  END IF;
  RETURN QUERY SELECT round(v_ss, 2), round(v_rop, 2), v_av, v_q, v_po;
END $$;

CREATE OR REPLACE FUNCTION receive_po(p_id int, p_location text, p_expiry date, p_user int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE o purchase_orders;
BEGIN
  UPDATE purchase_orders SET status = 'RECEIVED' WHERE id = p_id AND status = 'APPROVED' RETURNING * INTO o;
  IF NOT FOUND THEN RAISE EXCEPTION 'Phiếu chưa được duyệt hoặc đã nhận'; END IF;
  PERFORM receive_stock(o.product_id, p_location, p_expiry, o.qty, p_user, true);
END $$;

CREATE OR REPLACE VIEW alerts AS
SELECT 'HET_HAN' AS kind, p.sku, p.name, format('Lô #%s tại %s đã hết hạn, còn %s', l.id, l.location, l.qty) AS detail
  FROM lots l JOIN products p ON p.id = l.product_id WHERE l.qty > 0 AND l.expiry < CURRENT_DATE
UNION ALL SELECT 'CAN_HAN', p.sku, p.name, format('Lô #%s tại %s hết hạn ngày %s, còn %s', l.id, l.location, to_char(l.expiry, 'DD/MM/YYYY'), l.qty)
  FROM lots l JOIN products p ON p.id = l.product_id WHERE l.qty > 0 AND l.expiry BETWEEN CURRENT_DATE AND CURRENT_DATE + 30
UNION ALL SELECT 'SAP_HET', s.sku, s.name, format('Khả dụng %s ≤ ROP %s', s.on_hand + s.incoming - s.reserved, round(f.rop, 2))
  FROM stock s JOIN forecasts f ON f.product_id = s.id WHERE s.active AND s.on_hand + s.incoming - s.reserved <= f.rop
UNION ALL SELECT 'TON_DONG', s.sku, s.name, format('Tồn %s, vượt 2×(nhu cầu %s ngày + SS) = %s', s.on_hand, f.horizon, round(2 * (f.demand_horizon + f.ss), 2))
  FROM stock s JOIN forecasts f ON f.product_id = s.id WHERE s.active AND s.on_hand > 2 * (f.demand_horizon + f.ss);