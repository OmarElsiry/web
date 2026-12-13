-- Disposable database only. Expectations use integer cents and independent buyers.
BEGIN;
DO $test$
DECLARE
  buyer text;
  sale jsonb;
  returned jsonb;
  lines jsonb;
  price_cents integer;
  total_cents integer;
  paid_cents integer;
  opening_cents integer;
  units integer;
  return_units integer;
  refund_cents integer;
  expected_credit integer;
  expected_stock integer := 20000;
  expected_defective integer := 0;
  defective boolean;
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES ('matrix','matrix','fixture','ROOT',now());
  INSERT INTO "Category"(id,name) VALUES ('matrix','Matrix');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    VALUES ('matrix','Fixture','MATRIX','matrix',1,100);
  INSERT INTO "Location"(id,name,type) VALUES ('matrix','Warehouse','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('matrix','matrix','matrix',expected_stock);
  FOR i IN 1..1000 LOOP
    buyer := 'matrix-' || i;
    units := 1 + (i % 9);
    return_units := 1 + ((i / 9) % units);
    opening_cents := CASE WHEN i % 4 = 0 THEN 0 ELSE i * 29 END;
    price_cents := 1 + ((i * 197) % 200000);
    total_cents := units * price_cents;
    paid_cents := CASE i % 5 WHEN 0 THEN total_cents WHEN 1 THEN 0 ELSE total_cents * (i % 17) / 17 END;
    defective := i % 3 = 0;
    refund_cents := return_units * price_cents;
    expected_credit := least(total_cents - paid_cents, refund_cents);
    INSERT INTO "Customer"(id,name,"updatedAt") VALUES (buyer,buyer,now());
    lines := jsonb_build_array(jsonb_build_object('productId','matrix','quantity',units,'unitPrice',price_cents / 100.0));
    sale := public.create_sale_order('matrix',jsonb_build_object('customerId',buyer,'name',buyer,
      'method',CASE WHEN paid_cents = total_cents THEN 'CASH' ELSE 'CREDIT' END,
      'amountPaid',paid_cents / 100.0,'items',lines,
      'balanceCorrection',jsonb_build_object('expected',0,'value',opening_cents / 100.0)));
    ASSERT (sale->>'previousBalance')::numeric * 100 = opening_cents, sale::text;
    ASSERT (sale->>'currentBalance')::numeric * 100 = opening_cents + total_cents - paid_cents;
    SELECT jsonb_build_array(jsonb_build_object('itemId',id,'productId','matrix','expectedAvailable',units,
      'quantity',return_units,'unitPrice',price_cents / 100.0,'condition',CASE WHEN defective THEN 'DEFECTIVE' ELSE 'NEW' END))
    INTO lines FROM "InvoiceItem" WHERE "invoiceId" = sale->>'id';
    returned := public.record_order_refund('matrix',buyer,sale->>'id',jsonb_build_object('items',lines));
    ASSERT (returned->>'debtApplied')::numeric * 100 = expected_credit, returned::text;
    ASSERT (returned->>'reimburse')::numeric * 100 = refund_cents - expected_credit;
    ASSERT (SELECT balance*100 FROM "Customer" WHERE id=buyer) = opening_cents + total_cents - paid_cents - expected_credit;
    expected_stock := expected_stock - units + CASE WHEN defective THEN 0 ELSE return_units END;
    expected_defective := expected_defective + CASE WHEN defective THEN return_units ELSE 0 END;
    ASSERT (SELECT quantity FROM "Inventory" WHERE id='matrix') = expected_stock;
    ASSERT (SELECT "defectiveStock" FROM "Product" WHERE id='matrix') = expected_defective;
  END LOOP;
END;
$test$;
ROLLBACK;
