import type { Request, Response } from "express";
import { LeaveRequestError } from "../services/leaveRequest.service.js";
import {
  applyLeave,
  cancelLeave,
  getLeaveReport,
  getLeaveRequestById,
  getLeaveRequests,
  getMyLeaveRequests,
  approveLeave,
  rejectLeave,
} from "../services/leaveRequest.service.js";

const actorFromRequest = (req: Request) =>
  req.user ? { id: req.user.id, role: req.user.role } : null;

const queryValue = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const filtersFromRequest = (req: Request) => ({
  employeeId: queryValue(req.query.employeeId),
  departmentId: queryValue(req.query.departmentId),
  leaveTypeId: queryValue(req.query.leaveTypeId),
  status: queryValue(req.query.status),
  fromDate: queryValue(req.query.fromDate),
  toDate: queryValue(req.query.toDate),
  search: queryValue(req.query.search),
});

const sendError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof LeaveRequestError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  console.error(fallback, error);
  res.status(500).json({ success: false, message: fallback });
};

export const applyLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    const { leaveTypeId, fromDate, toDate, fromSession, toSession, contactDetails, reason, ccRecipients, documentUrl } = req.body ?? {};
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    if (
      typeof leaveTypeId !== "string" ||
      typeof fromDate !== "string" ||
      typeof toDate !== "string" ||
      typeof reason !== "string" ||
      !reason.trim()
    ) {
      res.status(400).json({ success: false, message: "leaveTypeId, fromDate, toDate, and reason are required." });
      return;
    }
    if (contactDetails !== undefined && contactDetails !== null && typeof contactDetails !== "string") {
      res.status(400).json({ success: false, message: "contactDetails must be a string." });
      return;
    }
    if (documentUrl !== undefined && documentUrl !== null && typeof documentUrl !== "string") {
      res.status(400).json({ success: false, message: "documentUrl must be a string." });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const validatedCcRecipients = Array.isArray(ccRecipients)
      ? [...new Set(ccRecipients.filter((email: unknown): email is string =>
          typeof email === "string" && emailRegex.test(email)
        ))]
      : undefined;

    const data = await applyLeave(employeeId, {
      leaveTypeId,
      fromDate,
      toDate,
      fromSession,
      toSession,
      contactDetails,
      reason,
      ccRecipients: validatedCcRecipients,
      documentUrl: documentUrl || undefined,
    });
    res.status(201).json({ success: true, message: "Leave request submitted successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not submit the leave request.");
  }
};

export const getMyLeaveRequestsController = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.user?.id) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    res.json({ success: true, data: await getMyLeaveRequests(req.user.id) });
  } catch (error) {
    sendError(res, error, "Could not load your leave requests.");
  }
};

export const getAllLeaveRequestsController = async (req: Request, res: Response): Promise<void> => {
  try {
    const actor = actorFromRequest(req);
    if (!actor) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const data = await getLeaveRequests(actor, filtersFromRequest(req));
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load leave requests.");
  }
};

export const getLeaveReportController = async (req: Request, res: Response): Promise<void> => {
  try {
    const actor = actorFromRequest(req);
    if (!actor) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const year = queryValue(req.query.year);
    if (!year || !/^\d{4}$/.test(year)) {
      res.status(400).json({ success: false, message: "A report year is required." });
      return;
    }
    res.json({
      success: true,
      data: await getLeaveReport(actor, Number(year), filtersFromRequest(req)),
    });
  } catch (error) {
    sendError(res, error, "Could not load the leave report.");
  }
};

export const getLeaveRequestController = async (req: Request, res: Response): Promise<void> => {
  try {
    const actor = actorFromRequest(req);
    if (!actor) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const data = await getLeaveRequestById(req.params.id as string, actor);
    if (!data) {
      res.status(404).json({ success: false, message: "Leave request not found." });
      return;
    }
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load the leave request.");
  }
};

export const approveLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const actor = actorFromRequest(req);
    if (!actor) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const approvalRemarks = req.body?.approvalRemarks;
    if (approvalRemarks !== undefined && approvalRemarks !== null && typeof approvalRemarks !== "string") {
      res.status(400).json({ success: false, message: "approvalRemarks must be a string." });
      return;
    }
    const data = await approveLeave(req.params.id as string, actor, approvalRemarks);
    res.json({ success: true, message: "Leave approved successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not approve the leave request.");
  }
};

export const rejectLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const actor = actorFromRequest(req);
    if (!actor) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const rejectionReason = req.body?.rejectionReason;
    if (typeof rejectionReason !== "string" || !rejectionReason.trim()) {
      res.status(400).json({ success: false, message: "A rejection reason is required." });
      return;
    }
    const data = await rejectLeave(req.params.id as string, actor, rejectionReason);
    res.json({ success: true, message: "Leave rejected successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not reject the leave request.");
  }
};

export const cancelLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    const data = await cancelLeave(req.params.id as string, employeeId);
    res.json({ success: true, message: "Leave cancelled successfully.", data });
  } catch (error) {
    sendError(res, error, "Could not cancel the leave request.");
  }
};
