-- CreateEnum
CREATE TYPE "HolidayCategory" AS ENUM ('NATIONAL', 'FESTIVAL', 'RESTRICTED', 'COMPANY');

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "category" "HolidayCategory" NOT NULL DEFAULT 'NATIONAL',
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "year" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Holiday_year_idx" ON "Holiday"("year");

-- CreateIndex
CREATE INDEX "Holiday_date_idx" ON "Holiday"("date");
