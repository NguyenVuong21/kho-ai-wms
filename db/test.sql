\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE r record; f numeric[] := array_fill(10::numeric, ARRAY[30]); o int; s int; ok boolean;
BEGIN
  o := reserve_order(1,'KH',40); PERFORM ship_order(o,2);
  ASSERT (SELECT qty FROM lots WHERE id=1)=0 AND (SELECT qty FROM lots WHERE id=2)=40, 'FEFO';
  SELECT * INTO r FROM run_auto_po(1,f,4,14,'moving_average');
  ASSERT r.ss=14.76 AND r.rop=64.76 AND r.available=40 AND r.q_order=115 AND r.po_id IS NOT NULL, 'Auto-PO';
  SELECT * INTO r FROM run_auto_po(1,f,4,14,'moving_average');
  ASSERT r.po_id IS NULL, 'khong sinh trung';
  PERFORM approve_po((SELECT id FROM purchase_orders),100,2);
  ASSERT (SELECT incoming FROM stock WHERE id=1)=100, 'approve';
  PERFORM receive_po((SELECT id FROM purchase_orders),'A-05',NULL,3);
  ASSERT (SELECT on_hand FROM stock WHERE id=1)=140, 'receive';
  ok:=false; BEGIN PERFORM reserve_order(1,'KH',9999); EXCEPTION WHEN raise_exception THEN ok:=true; END; ASSERT ok,'vuot ton';
  ok:=false; BEGIN PERFORM receive_stock(1,'A-06',NULL,1001,1); EXCEPTION WHEN raise_exception THEN ok:=true; END; ASSERT ok,'suc chua';
  s := start_stocktake('A',3);
  ok:=false; BEGIN PERFORM approve_stocktake(s,2); EXCEPTION WHEN raise_exception THEN ok:=true; END; ASSERT ok,'chua dem';
  UPDATE stocktake_lines SET counted_qty=system_qty;
  UPDATE stocktake_lines SET counted_qty=35 WHERE lot_id=2;
  PERFORM approve_stocktake(s,2);
  ASSERT (SELECT qty FROM lots WHERE id=2)=35, 'kiem ke';
  ASSERT (SELECT count(*) FROM alerts WHERE kind='HET_HAN')=1, 'canh bao';
  RAISE NOTICE 'ALL TESTS PASSED';
END $$;
ROLLBACK;
