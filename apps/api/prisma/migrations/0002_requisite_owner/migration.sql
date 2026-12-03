ALTER TABLE "requisites" ADD COLUMN "employee_id" UUID;

ALTER TABLE "requisites"
  ADD CONSTRAINT "requisites_employee_id_fkey"
  FOREIGN KEY ("employee_id") REFERENCES "employees"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "requisites_employee_id_idx" ON "requisites"("employee_id");
