BEGIN;
ALTER TABLE "order_status_configs" ADD COLUMN "workflow_name" TEXT;
UPDATE "order_status_configs" SET "workflow_name" = "name";
ALTER TABLE "order_status_configs" ALTER COLUMN "workflow_name" SET NOT NULL;
CREATE UNIQUE INDEX "order_status_configs_workflow_name_key" ON "order_status_configs"("workflow_name");
COMMIT;
