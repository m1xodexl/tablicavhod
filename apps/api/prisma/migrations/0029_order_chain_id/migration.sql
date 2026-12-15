BEGIN;
-- Keep the previous application from inserting or deleting a row during backfill.
LOCK TABLE "sheet_orders", "deleted_sheet_items" IN ACCESS EXCLUSIVE MODE;
CREATE SEQUENCE "sheet_orders_internal_id_seq" AS INTEGER START WITH 100001;
ALTER TABLE "sheet_orders" ADD COLUMN "internal_id" INTEGER,
  ADD COLUMN "legacy_copy" INTEGER NOT NULL DEFAULT 0;
ALTER SEQUENCE "sheet_orders_internal_id_seq" OWNED BY "sheet_orders"."internal_id";
ALTER TABLE "deleted_sheet_items" ADD COLUMN "internal_id" INTEGER;

-- Link only explicit handover events. External IDs and phone numbers can be reused.
CREATE TEMP TABLE chain_ids ON COMMIT DROP AS
WITH RECURSIVE known AS (
  SELECT id::text AS oid, employee_id, order_number FROM sheet_orders
  UNION ALL
  SELECT order_id::text, employee_id, order_number FROM deleted_sheet_items WHERE kind = 'ORDER'
), edges AS (
  SELECT DISTINCT ON (entity_id) entity_id AS child, previous_data->>'sourceOrderId' AS parent
  FROM audit_logs WHERE action = 'SHEET_ORDER_HANDOVER_CLAIMED'
    AND entity_type = 'SheetOrder' AND previous_data->>'sourceOrderId' IS NOT NULL
  ORDER BY entity_id, created_at DESC
), paths AS (
  SELECT oid AS child, oid AS ancestor, ARRAY[oid] AS visited FROM known
  UNION ALL
  SELECT p.child, e.parent, p.visited || e.parent FROM paths p
  JOIN edges e ON e.child = p.ancestor WHERE NOT e.parent = ANY(p.visited)
), roots AS (
  SELECT DISTINCT ON (child) child, ancestor FROM paths
  ORDER BY child, cardinality(visited) DESC
), numbers AS MATERIALIZED (
  SELECT ancestor, nextval('sheet_orders_internal_id_seq')::integer AS code
  FROM (SELECT DISTINCT ancestor FROM roots) all_roots
)
SELECT k.oid, n.code,
  -- Retain existing duplicate rows without opening a second slot for future claims.
  (row_number() OVER (PARTITION BY n.code, k.employee_id ORDER BY k.order_number, k.oid) - 1)::integer AS ordinal
FROM known k JOIN roots r ON r.child = k.oid JOIN numbers n ON n.ancestor = r.ancestor;

UPDATE sheet_orders s SET internal_id = c.code, legacy_copy = c.ordinal
FROM chain_ids c WHERE s.id::text = c.oid;
UPDATE deleted_sheet_items d SET internal_id = c.code,
  payload = d.payload || jsonb_build_object('internalId', c.code, 'legacyCopy', c.ordinal)
FROM chain_ids c WHERE d.kind = 'ORDER' AND d.order_id::text = c.oid;
ALTER TABLE "sheet_orders" ALTER COLUMN "internal_id" SET NOT NULL,
  ALTER COLUMN "internal_id" SET DEFAULT nextval('sheet_orders_internal_id_seq');
CREATE UNIQUE INDEX "sheet_orders_internal_id_employee_id_legacy_copy_key"
  ON "sheet_orders" ("internal_id", "employee_id", "legacy_copy");
CREATE INDEX "deleted_sheet_items_internal_id_employee_id_idx"
  ON "deleted_sheet_items" ("internal_id", "employee_id");
COMMIT;
