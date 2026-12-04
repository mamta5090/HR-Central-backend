import type { Request, Response } from "express";
import { PolicyAssignmentType } from "../generated/prisma/enums.js";
import {
  assignPolicy,
  getPolicyAssignments,
  removeAssignment,
  getEmployeesForAssignment,
} from "../services/policyAssignment.service.js";

export const assignPolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const { policyId, type, employeeId, departmentId, designationId } = req.body;

    if (
      typeof policyId !== "string" ||
      typeof type !== "string" ||
      !Object.values(PolicyAssignmentType).includes(type as PolicyAssignmentType)
    ) {
      res.status(400).json({ success: false, message: "policyId and a valid assignment type are required" });
      return;
    }

    if (type === PolicyAssignmentType.EMPLOYEE && typeof employeeId !== "string") {
      res.status(400).json({ success: false, message: "employeeId is required for EMPLOYEE assignment type" });
      return;
    }

    if (type === PolicyAssignmentType.DEPARTMENT && typeof departmentId !== "string") {
      res.status(400).json({ success: false, message: "departmentId is required for DEPARTMENT assignment type" });
      return;
    }

    if (type === PolicyAssignmentType.DESIGNATION && typeof designationId !== "string") {
      res.status(400).json({ success: false, message: "designationId is required for DESIGNATION assignment type" });
      return;
    }
    if (
      [employeeId, departmentId, designationId].some(
        (value) => value !== undefined && typeof value !== "string"
      )
    ) {
      res.status(400).json({ success: false, message: "Assignment identifiers must be strings" });
      return;
    }

    const assignment = await assignPolicy({
      policyId,
      type: type as PolicyAssignmentType,
      employeeId,
      departmentId,
      designationId,
    });
    res.status(201).json({ success: true, message: "Policy assigned successfully", data: assignment });
  } catch (error: any) {
    console.error("ASSIGN POLICY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to assign policy" });
  }
};

export const getPolicyAssignmentsController = async (req: Request, res: Response): Promise<void> => {
  try {
    const policyId = req.params.policyId as string;
    const data = await getPolicyAssignments(policyId);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET POLICY ASSIGNMENTS ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch policy assignments" });
  }
};

export const removeAssignmentController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    await removeAssignment(id);
    res.json({ success: true, message: "Assignment removed successfully" });
  } catch (error: any) {
    console.error("REMOVE ASSIGNMENT ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to remove assignment" });
  }
};

export const getEmployeesForAssignmentController = async (req: Request, res: Response): Promise<void> => {
  try {
    const type = req.query.type as string;
    const employeeId = req.query.employeeId as string;
    const departmentId = req.query.departmentId as string;
    const designationId = req.query.designationId as string;

    if (!Object.values(PolicyAssignmentType).includes(type as PolicyAssignmentType)) {
      res.status(400).json({ success: false, message: "type query parameter is required" });
      return;
    }

    const employees = await getEmployeesForAssignment(
      type as PolicyAssignmentType,
      employeeId,
      departmentId,
      designationId
    );
    res.json({ success: true, data: employees });
  } catch (error) {
    console.error("GET EMPLOYEES FOR ASSIGNMENT ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch employees" });
  }
};
