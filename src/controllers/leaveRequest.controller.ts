import type { Request, Response } from "express";
import {
  applyLeave,
  getMyLeaveRequests,
  getAllLeaveRequests,
  getLeaveRequestById,
  approveLeave,
  rejectLeave,
  cancelLeave,
} from "../services/leaveRequest.service.js";

export const applyLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    const { leaveTypeId, fromDate, toDate, fromSession, toSession, contactDetails, reason, ccRecipients, documentUrl } = req.body;

    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    if (!leaveTypeId || !fromDate || !toDate || !reason) {
      res.status(400).json({ success: false, message: "leaveTypeId, fromDate, toDate, and reason are required" });
      return;
    }

    // Validate CC recipients on the backend
    let validatedCcRecipients: string[] | undefined;
    if (ccRecipients && Array.isArray(ccRecipients)) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const validEmails = ccRecipients.filter(
        (email: unknown): email is string =>
          typeof email === "string" && emailRegex.test(email)
      );
      // Remove duplicates
      validatedCcRecipients = [...new Set(validEmails)];
    }

    const request = await applyLeave(employeeId, {
      leaveTypeId, fromDate, toDate, fromSession, toSession, contactDetails, reason,
      ccRecipients: validatedCcRecipients,
      documentUrl: documentUrl || undefined,
    });

    res.status(201).json({ success: true, message: "Leave request submitted successfully", data: request });
  } catch (error: any) {
    console.error("APPLY LEAVE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to submit leave request" });
  }
};

export const getMyLeaveRequestsController = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = req.user?.id;

    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const data = await getMyLeaveRequests(employeeId);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET MY LEAVE REQUESTS ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave requests" });
  }
};

export const getAllLeaveRequestsController = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await getAllLeaveRequests();
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET ALL LEAVE REQUESTS ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave requests" });
  }
};

export const getLeaveRequestController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await getLeaveRequestById(id);

    if (!data) {
      res.status(404).json({ success: false, message: "Leave request not found" });
      return;
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE REQUEST ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave request" });
  }
};

export const approveLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const approvedBy = req.user?.id;

    if (!approvedBy) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const data = await approveLeave(id, approvedBy);
    res.json({ success: true, message: "Leave approved successfully", data });
  } catch (error: any) {
    console.error("APPROVE LEAVE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to approve leave" });
  }
};

export const rejectLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { rejectionReason } = req.body;

    if (!rejectionReason) {
      res.status(400).json({ success: false, message: "rejectionReason is required" });
      return;
    }

    const data = await rejectLeave(id, rejectionReason);
    res.json({ success: true, message: "Leave rejected successfully", data });
  } catch (error: any) {
    console.error("REJECT LEAVE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to reject leave" });
  }
};

export const cancelLeaveController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const employeeId = req.user?.id;

    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const data = await cancelLeave(id, employeeId);
    res.json({ success: true, message: "Leave cancelled successfully", data });
  } catch (error: any) {
    console.error("CANCEL LEAVE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to cancel leave" });
  }
};
