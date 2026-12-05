import prisma from "../config/prisma.js";
import { uploadFileToS3, deleteFileFromS3 } from "./s3.service.js";
import { parseHolidayText } from "./pdfParser.service.js";
import type { Express } from "express";

type UploadPdfInput = {
  file: Express.Multer.File;
  year: number;
  uploadedById: string;
  text: string;
};

/**
 * Upload a holiday calendar PDF, parse it, and save extracted holidays.
 * If a PDF already exists for the same year, replace it (delete old + holidays).
 * Uses a database transaction for consistency.
 */
export const uploadLeaveCalendarPdf = async (data: UploadPdfInput) => {
  const { file, year, uploadedById, text } = data;

  // PDF.js runs in the browser (DOMMatrix is unavailable in Node), so the
  // client extracts the text and sends it with the upload. Parse the text here.
  const extractedHolidays = parseHolidayText(text);

  // Upload the new PDF to S3 (or local storage)
  const { url, key } = await uploadFileToS3(file, `leave-calendar/${year}`);

  // Use a transaction: delete old data + insert new data atomically
  const result = await prisma.$transaction(async (tx) => {
    // Delete existing PDF and holidays for this year
    const existing = await tx.leaveCalendarPdf.findFirst({
      where: { year },
    });

    if (existing) {
      // Delete old holidays for this year
      await tx.holiday.deleteMany({ where: { year } });

      // Delete old PDF from S3/local storage
      try {
        await deleteFileFromS3(existing.fileKey);
      } catch (err) {
        console.error("Failed to delete old PDF from storage:", err);
      }

      // Delete old PDF record
      await tx.leaveCalendarPdf.delete({ where: { id: existing.id } });
    }

    // Create new PDF record
    const pdfRecord = await tx.leaveCalendarPdf.create({
      data: {
        fileName: file.originalname,
        fileUrl: url,
        fileKey: key,
        fileSize: file.size,
        mimeType: file.mimetype,
        year,
        uploadedById,
      },
    });

    // Insert extracted holidays in a single batch
    await tx.holiday.createMany({
      data: extractedHolidays.map((h) => ({
        title: h.name,
        date: new Date(h.date),
        category: h.category as any,
        isMandatory: h.type === "MANDATORY",
        description: h.description || null,
        year,
      })),
    });

    const holidayRecords = await tx.holiday.findMany({ where: { year } });

    return { pdf: pdfRecord, holidays: holidayRecords };
  });

  return result;
};

/**
 * Get the leave calendar data for a year: PDF info + holidays.
 */
export const getLeaveCalendarData = async (year?: number) => {
  const targetYear = year || new Date().getFullYear();

  const pdf = await prisma.leaveCalendarPdf.findFirst({
    where: { year: targetYear },
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const holidays = await prisma.holiday.findMany({
    where: { year: targetYear },
    orderBy: { date: "asc" },
  });

  return { pdf, holidays };
};

/**
 * Get just the PDF info (backward compatibility).
 */
export const getLeaveCalendarPdf = async (year?: number) => {
  const targetYear = year || new Date().getFullYear();

  return prisma.leaveCalendarPdf.findFirst({
    where: { year: targetYear },
    include: {
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });
};

/**
 * Delete the leave calendar PDF and its associated holidays.
 * Accepts either an ID or a year number string.
 */
export const deleteLeaveCalendarPdf = async (identifier: string) => {
  // Try finding by ID first, then by year
  let record = await prisma.leaveCalendarPdf.findUnique({ where: { id: identifier } });

  if (!record) {
    const yearNum = parseInt(identifier);
    if (!isNaN(yearNum)) {
      record = await prisma.leaveCalendarPdf.findFirst({ where: { year: yearNum } });
    }
  }

  if (!record) {
    throw new Error("Leave calendar PDF not found");
  }

  await prisma.$transaction(async (tx) => {
    // Delete associated holidays for this year
    await tx.holiday.deleteMany({ where: { year: record.year } });

    // Delete PDF from S3/local storage
    try {
      await deleteFileFromS3(record.fileKey);
    } catch (err) {
      console.error("Failed to delete PDF from storage:", err);
    }

    // Delete PDF record
    await tx.leaveCalendarPdf.delete({ where: { id: record.id } });
  });

  return record;
};
