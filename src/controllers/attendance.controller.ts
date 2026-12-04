import type { Request, Response } from "express";
import { AttendanceStatus } from "../generated/prisma/enums.js";
import {
  AttendanceServiceError,
  checkIn,
  checkOut,
  createManualAttendance,
  getMonthlyAttendanceReport,
  getMyAttendance,
  getTodayAttendance,
  listAttendance,
  updateAttendance,
} from "../services/attendance.service.js";

const queryValue = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const queryInteger = (value: unknown, fallback: number): number => {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AttendanceServiceError("Pagination values must be positive integers.", 400);
  }
  return parsed;
};

const filtersFromRequest = (req: Request) => ({
  date: queryValue(req.query.date),
  month: queryValue(req.query.month),
  employeeId: queryValue(req.query.employeeId),
  departmentId: queryValue(req.query.departmentId),
  search: queryValue(req.query.search),
  status: queryValue(req.query.status),
  page: queryInteger(req.query.page, 1),
  limit: queryInteger(req.query.limit, 25),
});

const sendError = (res: Response, error: unknown, fallbackMessage: string) => {
  if (error instanceof AttendanceServiceError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({ success: false, message: fallbackMessage });
};

const validStatus = (value: unknown): value is AttendanceStatus =>
  typeof value === "string" &&
  Object.values(AttendanceStatus).includes(value as AttendanceStatus);

export const getTodayAttendanceController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    res.json({ success: true, data: await getTodayAttendance(employeeId) });
  } catch (error) {
    sendError(res, error, "Could not load today's attendance.");
  }
};

export const getMyAttendanceController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    res.json({
      success: true,
      data: await getMyAttendance(employeeId, queryValue(req.query.month)),
    });
  } catch (error) {
    sendError(res, error, "Could not load your attendance.");
  }
};

export const getAttendanceListController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    res.json({ success: true, data: await listAttendance(filtersFromRequest(req)) });
  } catch (error) {
    sendError(res, error, "Could not load attendance records.");
  }
};

export const getTeamAttendanceController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (!req.user?.id) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    res.json({
      success: true,
      data: await listAttendance(filtersFromRequest(req), req.user.id),
    });
  } catch (error) {
    sendError(res, error, "Could not load team attendance.");
  }
};

export const getDailyAttendanceReportController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const date = queryValue(req.query.date);
    if (!date) {
      res.status(400).json({ success: false, message: "A date in YYYY-MM-DD format is required." });
      return;
    }
    res.json({
      success: true,
      data: await listAttendance({ ...filtersFromRequest(req), date }),
    });
  } catch (error) {
    sendError(res, error, "Could not load the daily attendance report.");
  }
};

export const getMonthlyAttendanceReportController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const month = queryValue(req.query.month);
    if (!month) {
      res.status(400).json({ success: false, message: "A month in YYYY-MM format is required." });
      return;
    }
    res.json({ success: true, data: await getMonthlyAttendanceReport(month) });
  } catch (error) {
    sendError(res, error, "Could not load the monthly attendance report.");
  }
};

export const checkInController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const data = await checkIn(employeeId);
    res.status(201).json({ success: true, message: "Checked in successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not check in.");
  }
};

export const checkOutController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const data = await checkOut(employeeId);
    res.json({ success: true, message: "Checked out successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not check out.");
  }
};

export const createManualAttendanceController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { employeeId, date, checkInAt, checkOutAt, status, notes } = req.body ?? {};
    if (typeof employeeId !== "string" || typeof date !== "string" || !validStatus(status)) {
      res.status(400).json({
        success: false,
        message: "employeeId, date, and a valid attendance status are required.",
      });
      return;
    }
    if (notes !== undefined && notes !== null && typeof notes !== "string") {
      res.status(400).json({ success: false, message: "notes must be a string." });
      return;
    }
    const data = await createManualAttendance({
      employeeId,
      date,
      checkInAt,
      checkOutAt,
      status,
      notes,
    });
    res.status(201).json({ success: true, message: "Attendance recorded.", data });
  } catch (error) {
    sendError(res, error, "Could not create the attendance record.");
  }
};

export const updateAttendanceController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { employeeId, date, checkInAt, checkOutAt, status, notes } = req.body ?? {};
    if (employeeId !== undefined && typeof employeeId !== "string") {
      res.status(400).json({ success: false, message: "employeeId must be a string." });
      return;
    }
    if (date !== undefined && typeof date !== "string") {
      res.status(400).json({ success: false, message: "date must use YYYY-MM-DD format." });
      return;
    }
    if (status !== undefined && !validStatus(status)) {
      res.status(400).json({ success: false, message: "Invalid attendance status." });
      return;
    }
    if (notes !== undefined && notes !== null && typeof notes !== "string") {
      res.status(400).json({ success: false, message: "notes must be a string." });
      return;
    }
    const data = await updateAttendance(req.params.id as string, {
      employeeId,
      date,
      checkInAt,
      checkOutAt,
      status,
      notes,
    });
    res.json({ success: true, message: "Attendance updated.", data });
  } catch (error) {
    sendError(res, error, "Could not update the attendance record.");
  }
};
