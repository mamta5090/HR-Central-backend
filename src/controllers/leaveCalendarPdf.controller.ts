import type { Request, Response } from "express";
import {
  uploadLeaveCalendarPdf,
  getLeaveCalendarData,
  deleteLeaveCalendarPdf,
} from "../services/leaveCalendarPdf.service.js";

export const uploadLeaveCalendarPdfController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;

    if (!employeeId) {
      res
        .status(401)
        .json({ success: false, message: "Authentication required" });
      return;
    }

    if (!req.file) {
      res
        .status(400)
        .json({ success: false, message: "No file uploaded" });
      return;
    }

    // Validate PDF mime type
    if (req.file.mimetype !== "application/pdf") {
      res
        .status(400)
        .json({ success: false, message: "Only PDF files are allowed" });
      return;
    }

    const year = req.body.year
      ? Number(req.body.year)
      : new Date().getFullYear();

    if (Number.isNaN(year) || year < 2000 || year > 2100) {
      res
        .status(400)
        .json({ success: false, message: "Invalid year value" });
      return;
    }

    const text = typeof req.body?.text === "string" ? req.body.text : "";

    if (!text.trim()) {
      res.status(400).json({
        success: false,
        message:
          "Could not read the selected PDF. Please refresh the page and try again.",
      });
      return;
    }

    const { pdf, holidays } = await uploadLeaveCalendarPdf({
      file: req.file,
      year,
      uploadedById: employeeId,
      text,
    });

    res.status(200).json({
      success: true,
      message: "Holiday calendar PDF uploaded and parsed successfully",
      data: { pdf, holidays },
    });
  } catch (error: any) {
    console.error("UPLOAD LEAVE CALENDAR PDF ERROR:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to upload PDF",
    });
  }
};

export const getLeaveCalendarPdfController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const year = req.query.year ? Number(req.query.year) : undefined;

    if (year && (Number.isNaN(year) || year < 2000 || year > 2100)) {
      res
        .status(400)
        .json({ success: false, message: "Invalid year value" });
      return;
    }

    const data = await getLeaveCalendarData(year);

    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE CALENDAR PDF ERROR:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch leave calendar data",
    });
  }
};

export const deleteLeaveCalendarPdfController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id as string;
    const record = await deleteLeaveCalendarPdf(id);

    res.json({
      success: true,
      message: "Leave calendar PDF and associated holidays deleted successfully",
      data: record,
    });
  } catch (error: any) {
    console.error("DELETE LEAVE CALENDAR PDF ERROR:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to delete PDF",
    });
  }
};
