INSERT INTO "employees" ("id", "display_name", "role", "is_active", "created_at", "updated_at")
SELECT 'b204cc68-6a81-41e3-a9a9-7c7396539af1'::uuid, 'Технический администратор', 'TECH_ADMIN'::"EmployeeRole", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "employees" WHERE "role" = 'TECH_ADMIN');
