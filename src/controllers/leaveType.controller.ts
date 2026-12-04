import type { Request, Response } from "express";
import { LeaveCategory } from "../generated/prisma/enums.js";
import {
  createLeaveType,
  getLeaveTypes,
  getActiveLeaveTypes,
  getLeaveTypeById,
  updateLeaveType,
  deactivateLeaveType,
  activateLeaveType,
} from "../services/leaveType.service.js";

export const createLeaveTypeController = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, code, description, category, isPaid, allowHalfDay, requiresApproval, requiresDocument, canEmployeeApply } = req.body;

    if (typeof name !== "string" || typeof code !== "string") {
      res.status(400).json({ success: false, message: "name and code are required" });
      return;
    }
    if (category !== undefined && !Object.values(LeaveCategory).includes(category)) {
      res.status(400).json({ success: false, message: "Invalid leave category" });
      return;
    }
    if ([isPaid, allowHalfDay, requiresApproval, requiresDocument, canEmployeeApply]
      .some((value) => value !== undefined && typeof value !== "boolean")) {
      res.status(400).json({ success: false, message: "Leave type options must be boolean values" });
      return;
    }

    const leaveType = await createLeaveType({
      name, code, description, category, isPaid, allowHalfDay, requiresApproval, requiresDocument, canEmployeeApply,
    });

    res.status(201).json({ success: true, message: "Leave type created successfully", data: leaveType });
  } catch (error: any) {
    console.error("CREATE LEAVE TYPE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to create leave type" });
  }
};

export const getLeaveTypesController = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await getLeaveTypes();
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE TYPES ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave types" });
  }
};

export const getActiveLeaveTypesController = async (req: Request, res: Response): Promise<void> => {
  try {
    const applicableOnly = req.user?.role === "EMPLOYEE" || req.user?.role === "MANAGER";
    const data = await getActiveLeaveTypes(applicableOnly);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET ACTIVE LEAVE TYPES ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch active leave types" });
  }
};

export const getLeaveTypeController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await getLeaveTypeById(id);

    if (!data) {
      res.status(404).json({ success: false, message: "Leave type not found" });
      return;
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE TYPE ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave type" });
  }
};

export const updateLeaveTypeController = async (req: Request, res: Response): Promise<void> => {
  try {
    const { category, isPaid, allowHalfDay, requiresApproval, requiresDocument, canEmployeeApply } = req.body ?? {};
    if (category !== undefined && !Object.values(LeaveCategory).includes(category)) {
      res.status(400).json({ success: false, message: "Invalid leave category" });
      return;
    }
    if ([isPaid, allowHalfDay, requiresApproval, requiresDocument, canEmployeeApply]
      .some((value) => value !== undefined && typeof value !== "boolean")) {
      res.status(400).json({ success: false, message: "Leave type options must be boolean values" });
      return;
    }
    const id = req.params.id as string;
    const data = await updateLeaveType(id, req.body);
    res.json({ success: true, message: "Leave type updated successfully", data });
  } catch (error: any) {
    console.error("UPDATE LEAVE TYPE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to update leave type" });
  }
};

export const deactivateLeaveTypeController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    await deactivateLeaveType(id);
    res.json({ success: true, message: "Leave type deactivated successfully" });
  } catch (error: any) {
    console.error("DEACTIVATE LEAVE TYPE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to deactivate leave type" });
  }
};

export const activateLeaveTypeController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await activateLeaveType(id);
    res.json({ success: true, message: "Leave type activated successfully", data });
  } catch (error: any) {
    console.error("ACTIVATE LEAVE TYPE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to activate leave type" });
  }
};
