ALTER TABLE "sheet_order_phones" ADD COLUMN "full_name" TEXT;

UPDATE "sheet_order_phones" AS phone
SET "full_name" = orders."full_name"
FROM "sheet_orders" AS orders
WHERE phone."sheet_order_id" = orders."id"
  AND phone."sort_order" = 0
  AND orders."full_name" IS NOT NULL;
