-- CreateTable
CREATE TABLE "LeaveCalendarPdf" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeaveCalendarPdf_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeaveCalendarPdf_year_idx" ON "LeaveCalendarPdf"("year");

-- CreateIndex
CREATE INDEX "LeaveCalendarPdf_uploadedById_idx" ON "LeaveCalendarPdf"("uploadedById");

-- AddForeignKey
ALTER TABLE "LeaveCalendarPdf" ADD CONSTRAINT "LeaveCalendarPdf_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
