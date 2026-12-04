-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "OnboardingTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "OnboardingTaskTeam" AS ENUM ('HR', 'IT', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "EmployeeDocumentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "EmployeeDocument" ADD COLUMN     "onboardingTaskId" TEXT,
ADD COLUMN     "reviewRemarks" TEXT,
ADD COLUMN     "reviewStatus" "EmployeeDocumentStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT;

-- CreateTable
CREATE TABLE "EmployeeOnboarding" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "createdById" TEXT,
    "joiningDate" DATE NOT NULL,
    "deadline" DATE NOT NULL,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeOnboarding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingTask" (
    "id" TEXT NOT NULL,
    "onboardingId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "team" "OnboardingTaskTeam" NOT NULL,
    "status" "OnboardingTaskStatus" NOT NULL DEFAULT 'PENDING',
    "requiresDocument" BOOLEAN NOT NULL DEFAULT false,
    "assignedToId" TEXT,
    "dueAt" DATE,
    "completedAt" TIMESTAMP(3),
    "overdueNotifiedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeOnboarding_employeeId_key" ON "EmployeeOnboarding"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeOnboarding_status_deadline_idx" ON "EmployeeOnboarding"("status", "deadline");

-- CreateIndex
CREATE INDEX "EmployeeOnboarding_createdAt_idx" ON "EmployeeOnboarding"("createdAt");

-- CreateIndex
CREATE INDEX "OnboardingTask_onboardingId_status_idx" ON "OnboardingTask"("onboardingId", "status");

-- CreateIndex
CREATE INDEX "OnboardingTask_assignedToId_status_dueAt_idx" ON "OnboardingTask"("assignedToId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "OnboardingTask_status_dueAt_overdueNotifiedAt_idx" ON "OnboardingTask"("status", "dueAt", "overdueNotifiedAt");

-- CreateIndex
CREATE INDEX "EmployeeDocument_reviewStatus_createdAt_idx" ON "EmployeeDocument"("reviewStatus", "createdAt");

-- CreateIndex
CREATE INDEX "EmployeeDocument_onboardingTaskId_idx" ON "EmployeeDocument"("onboardingTaskId");

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_onboardingTaskId_fkey" FOREIGN KEY ("onboardingTaskId") REFERENCES "OnboardingTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeOnboarding" ADD CONSTRAINT "EmployeeOnboarding_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeOnboarding" ADD CONSTRAINT "EmployeeOnboarding_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingTask" ADD CONSTRAINT "OnboardingTask_onboardingId_fkey" FOREIGN KEY ("onboardingId") REFERENCES "EmployeeOnboarding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingTask" ADD CONSTRAINT "OnboardingTask_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingTask" ADD CONSTRAINT "OnboardingTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
