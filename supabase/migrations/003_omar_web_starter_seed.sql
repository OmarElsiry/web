-- ============================================================================
-- Migration 003: Idempotent Starter Data Seed for Zone Coffee Distribution
-- ============================================================================
-- Populates initial locations, categories, coffee products, warehouse stock,
-- and sample café customers ONLY if they do not already exist (ON CONFLICT DO NOTHING).
-- Safe to run multiple times in the Supabase SQL Editor.
-- ============================================================================

INSERT INTO public."Location" ("id", "name", "type")
VALUES
  ('loc-main-warehouse', 'Main Warehouse - Cairo', 'WAREHOUSE'),
  ('loc-delivery-van-1', 'Delivery Van #1 - Maadi & Zamalek', 'VEHICLE'),
  ('loc-delivery-van-2', 'Delivery Van #2 - New Cairo & Nasr City', 'VEHICLE')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO public."Category" ("id", "name")
VALUES
  ('cat-single-origin', 'Single Origin Beans'),
  ('cat-espresso-blends', 'Espresso Blends'),
  ('cat-turkish-coffee', 'Turkish & Arabic Coffee'),
  ('cat-syrups-sauces', 'Syrups & Sauces'),
  ('cat-packaging', 'Cups & Packaging')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO public."Product" (
  "id", "name", "sku", "categoryId", "costPrice", "baseSellingPrice",
  "retailPrice", "lowestRetailPrice", "wholesalePrice", "lowestWholesalePrice", "unit"
)
VALUES
  ('prod-eth-yirg-1kg', 'Ethiopian Yirgacheffe Washed 1kg', 'COF-ETH-1000', (SELECT "id" FROM public."Category" WHERE "name" = 'Single Origin Beans' LIMIT 1), 620.00, 880.00, 920.00, 850.00, 780.00, 740.00, 'kg'),
  ('prod-col-huila-1kg', 'Colombian Huila Supremo 1kg', 'COF-COL-1000', (SELECT "id" FROM public."Category" WHERE "name" = 'Single Origin Beans' LIMIT 1), 580.00, 820.00, 860.00, 790.00, 730.00, 700.00, 'kg'),
  ('prod-brz-santos-1kg', 'Brazilian Santos Dark Roast 1kg', 'COF-BRZ-1000', (SELECT "id" FROM public."Category" WHERE "name" = 'Espresso Blends' LIMIT 1), 460.00, 670.00, 700.00, 640.00, 590.00, 560.00, 'kg'),
  ('prod-zone-house-1kg', 'Zone Signature House Espresso 1kg', 'COF-ZNE-1000', (SELECT "id" FROM public."Category" WHERE "name" = 'Espresso Blends' LIMIT 1), 490.00, 720.00, 750.00, 690.00, 630.00, 600.00, 'kg'),
  ('prod-turk-med-500g', 'Turkish Coffee Medium Plain 500g', 'TRK-MED-500', (SELECT "id" FROM public."Category" WHERE "name" = 'Turkish & Arabic Coffee' LIMIT 1), 240.00, 350.00, 370.00, 330.00, 305.00, 290.00, 'pack'),
  ('prod-turk-card-500g', 'Turkish Coffee Extra Cardamom 500g', 'TRK-CRD-500', (SELECT "id" FROM public."Category" WHERE "name" = 'Turkish & Arabic Coffee' LIMIT 1), 285.00, 410.00, 430.00, 390.00, 360.00, 340.00, 'pack'),
  ('prod-syr-caramel-1l', 'Salted Caramel Barista Syrup 1L', 'SYR-CRM-1000', (SELECT "id" FROM public."Category" WHERE "name" = 'Syrups & Sauces' LIMIT 1), 210.00, 320.00, 340.00, 300.00, 280.00, 265.00, 'bottle'),
  ('prod-cup-12oz-500', 'Double-Wall Kraft Cups 12oz (500 pcs)', 'PKG-CUP-12OZ', (SELECT "id" FROM public."Category" WHERE "name" = 'Cups & Packaging' LIMIT 1), 420.00, 580.00, 610.00, 550.00, 520.00, 495.00, 'box')
ON CONFLICT ("sku") DO NOTHING;

INSERT INTO public."Inventory" ("id", "productId", "locationId", "quantity")
SELECT
  'inv-' || p."id",
  p."id",
  'loc-main-warehouse',
  CASE p."sku"
    WHEN 'COF-ETH-1000' THEN 45
    WHEN 'COF-COL-1000' THEN 60
    WHEN 'COF-BRZ-1000' THEN 120
    WHEN 'COF-ZNE-1000' THEN 95
    WHEN 'TRK-MED-500' THEN 80
    WHEN 'TRK-CRD-500' THEN 75
    WHEN 'SYR-CRM-1000' THEN 50
    ELSE 35
  END
FROM public."Product" p
WHERE p."sku" IN (
  'COF-ETH-1000', 'COF-COL-1000', 'COF-BRZ-1000', 'COF-ZNE-1000',
  'TRK-MED-500', 'TRK-CRD-500', 'SYR-CRM-1000', 'PKG-CUP-12OZ'
)
ON CONFLICT ("productId", "locationId") DO NOTHING;

INSERT INTO public."Customer" ("id", "name", "phone", "address", "governorate", "balance", "createdAt", "updatedAt")
VALUES
  ('cust-maadi-roastery', 'Maadi Roastery & Brew', '01001122334', 'Road 9, Maadi', 'Cairo', 0, NOW(), NOW()),
  ('cust-zamalek-espresso', 'Zamalek Espresso Bar', '01112233445', '26th of July Corridor, Zamalek', 'Cairo', 4250.00, NOW(), NOW()),
  ('cust-newcairo-bistro', 'Fifth Settlement Coffee Co.', '01223344556', 'North 90 Street, New Cairo', 'Cairo', 1850.00, NOW(), NOW()),
  ('cust-alex-corniche', 'Corniche Specialty Cafe', '01098877665', 'Stanley Bridge Corniche', 'Alexandria', 3100.00, NOW(), NOW())
ON CONFLICT ("name", "phone") DO NOTHING;
