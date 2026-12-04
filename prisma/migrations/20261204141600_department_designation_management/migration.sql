-- Restore Department.status, which was removed by an earlier migration.
ALTER TABLE "Department"
ADD COLUMN "status" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Department"
ADD COLUMN "headId" TEXT;

ALTER TABLE "Designation"
ADD COLUMN "status" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Department"
ADD CONSTRAINT "Department_headId_fkey"
FOREIGN KEY ("headId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Department_headId_idx" ON "Department"("headId");
CREATE INDEX "Designation_departmentId_idx" ON "Designation"("departmentId");

CREATE UNIQUE INDEX "Department_name_ci_key"
ON "Department"(LOWER(BTRIM("name")));

CREATE UNIQUE INDEX "Designation_departmentId_name_ci_key"
ON "Designation"(COALESCE("departmentId", ''), LOWER(BTRIM("name")));
