-- AlterTable
ALTER TABLE "Designation" ADD COLUMN     "departmentId" TEXT,
ADD COLUMN     "description" TEXT;

-- AddForeignKey
ALTER TABLE "Designation" ADD CONSTRAINT "Designation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
