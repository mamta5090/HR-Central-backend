CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'PROCESSED', 'PAID');
CREATE TYPE "PayrollHistoryAction" AS ENUM ('GENERATED', 'UPDATED', 'PROCESSED', 'PAID');
CREATE TYPE "LwpDeductionBasis" AS ENUM ('BASIC', 'GROSS');

CREATE TABLE "PayrollSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "companyName" TEXT NOT NULL DEFAULT 'HR-Central',
    "companyAddress" TEXT,
    "taxRegistrationId" TEXT,
    "currencyCode" TEXT NOT NULL DEFAULT 'INR',
    "weeklyOffDays" JSONB NOT NULL DEFAULT '[0,6]',
    "lwpDeductionBasis" "LwpDeductionBasis" NOT NULL DEFAULT 'GROSS',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SalaryStructure" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "basicSalary" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "monthlyBonus" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfRate" DECIMAL(7,4),
    "professionalTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SalaryStructure_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmployeeSalary" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "salaryStructureId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "basicSalary" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "allowances" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "monthlyBonus" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfRate" DECIMAL(7,4),
    "professionalTax" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "revisionReason" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmployeeSalary_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollRecord" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "salaryRevisionId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "PayrollStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledWorkDays" DECIMAL(7,2) NOT NULL,
    "attendanceDays" DECIMAL(7,2) NOT NULL,
    "paidLeaveDays" DECIMAL(7,2) NOT NULL,
    "unpaidLeaveDays" DECIMAL(7,2) NOT NULL,
    "absentDays" DECIMAL(7,2) NOT NULL,
    "unrecordedDays" DECIMAL(7,2) NOT NULL,
    "basicSalary" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL,
    "allowances" DECIMAL(12,2) NOT NULL,
    "bonus" DECIMAL(12,2) NOT NULL,
    "grossSalary" DECIMAL(12,2) NOT NULL,
    "pfDeduction" DECIMAL(12,2) NOT NULL,
    "professionalTax" DECIMAL(12,2) NOT NULL,
    "otherDeductions" DECIMAL(12,2) NOT NULL,
    "unpaidLeaveDeduction" DECIMAL(12,2) NOT NULL,
    "attendanceDeduction" DECIMAL(12,2) NOT NULL,
    "totalDeductions" DECIMAL(12,2) NOT NULL,
    "netSalary" DECIMAL(12,2) NOT NULL,
    "salaryStructureName" TEXT NOT NULL,
    "employeeSnapshot" JSONB NOT NULL,
    "companySnapshot" JSONB NOT NULL,
    "notes" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdById" TEXT,
    "paidById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollHistory" (
    "id" TEXT NOT NULL,
    "payrollRecordId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" "PayrollHistoryAction" NOT NULL,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PayrollHistory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SalaryStructure_name_key" ON "SalaryStructure"("name");
CREATE INDEX "SalaryStructure_isActive_idx" ON "SalaryStructure"("isActive");
CREATE INDEX "EmployeeSalary_employeeId_effectiveFrom_idx" ON "EmployeeSalary"("employeeId", "effectiveFrom");
CREATE INDEX "EmployeeSalary_salaryStructureId_idx" ON "EmployeeSalary"("salaryStructureId");
CREATE UNIQUE INDEX "PayrollRecord_employeeId_year_month_key" ON "PayrollRecord"("employeeId", "year", "month");
CREATE INDEX "PayrollRecord_year_month_status_idx" ON "PayrollRecord"("year", "month", "status");
CREATE INDEX "PayrollRecord_employeeId_year_month_idx" ON "PayrollRecord"("employeeId", "year", "month");
CREATE INDEX "PayrollHistory_payrollRecordId_createdAt_idx" ON "PayrollHistory"("payrollRecordId", "createdAt");
CREATE INDEX "PayrollHistory_actorId_idx" ON "PayrollHistory"("actorId");

ALTER TABLE "PayrollSettings"
ADD CONSTRAINT "PayrollSettings_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SalaryStructure"
ADD CONSTRAINT "SalaryStructure_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "EmployeeSalary"
ADD CONSTRAINT "EmployeeSalary_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EmployeeSalary"
ADD CONSTRAINT "EmployeeSalary_salaryStructureId_fkey"
FOREIGN KEY ("salaryStructureId") REFERENCES "SalaryStructure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeSalary"
ADD CONSTRAINT "EmployeeSalary_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PayrollRecord"
ADD CONSTRAINT "PayrollRecord_employeeId_fkey"
FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollRecord"
ADD CONSTRAINT "PayrollRecord_salaryRevisionId_fkey"
FOREIGN KEY ("salaryRevisionId") REFERENCES "EmployeeSalary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollHistory"
ADD CONSTRAINT "PayrollHistory_payrollRecordId_fkey"
FOREIGN KEY ("payrollRecordId") REFERENCES "PayrollRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollHistory"
ADD CONSTRAINT "PayrollHistory_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
