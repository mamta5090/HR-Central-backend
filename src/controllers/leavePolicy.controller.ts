import type { Request, Response } from "express";
import { AccrualType } from "../generated/prisma/enums.js";
import {
  createLeavePolicy,
  getLeavePolicies,
  getLeavePolicyById,
  updateLeavePolicy,
  addPolicyRule,
  removePolicyRule,
  activatePolicy,
  deactivatePolicy,
} from "../services/leavePolicy.service.js";

export const createLeavePolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, description, year } = req.body;

    if (!name || !year) {
      res.status(400).json({ success: false, message: "name and year are required" });
      return;
    }

    const policy = await createLeavePolicy({ name, description, year: Number(year) });
    res.status(201).json({ success: true, message: "Leave policy created successfully", data: policy });
  } catch (error: any) {
    console.error("CREATE LEAVE POLICY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to create leave policy" });
  }
};

export const getLeavePoliciesController = async (_req: Request, res: Response): Promise<void> => {
  try {
    const data = await getLeavePolicies();
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE POLICIES ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave policies" });
  }
};

export const getLeavePolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await getLeavePolicyById(id);

    if (!data) {
      res.status(404).json({ success: false, message: "Leave policy not found" });
      return;
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("GET LEAVE POLICY ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch leave policy" });
  }
};

export const updateLeavePolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await updateLeavePolicy(id, req.body);
    res.json({ success: true, message: "Leave policy updated successfully", data });
  } catch (error: any) {
    console.error("UPDATE LEAVE POLICY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to update leave policy" });
  }
};

export const addPolicyRuleController = async (req: Request, res: Response): Promise<void> => {
  try {
    const policyId = req.params.policyId as string;
    const { leaveTypeId, allocation, accrualType, carryForward, maxCarryForward, encashmentAllowed, allowNegativeBalance } = req.body;

    if (!leaveTypeId || allocation === undefined) {
      res.status(400).json({ success: false, message: "leaveTypeId and allocation are required" });
      return;
    }
    if (
      accrualType !== undefined &&
      !Object.values(AccrualType).includes(accrualType)
    ) {
      res.status(400).json({ success: false, message: "Invalid accrual type" });
      return;
    }
    if (
      [carryForward, encashmentAllowed, allowNegativeBalance].some(
        (value) => value !== undefined && typeof value !== "boolean"
      )
    ) {
      res.status(400).json({ success: false, message: "Policy rule options must be boolean values" });
      return;
    }

    const rule = await addPolicyRule(policyId, {
      leaveTypeId,
      allocation: Number(allocation),
      accrualType,
      carryForward,
      maxCarryForward: maxCarryForward !== undefined ? Number(maxCarryForward) : undefined,
      encashmentAllowed,
      allowNegativeBalance,
    });

    res.status(201).json({ success: true, message: "Policy rule saved successfully", data: rule });
  } catch (error: any) {
    console.error("ADD POLICY RULE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to save policy rule" });
  }
};

export const removePolicyRuleController = async (req: Request, res: Response): Promise<void> => {
  try {
    const policyId = req.params.policyId as string;
    const ruleId = req.params.ruleId as string;
    await removePolicyRule(policyId, ruleId);
    res.json({ success: true, message: "Policy rule removed successfully" });
  } catch (error: any) {
    console.error("REMOVE POLICY RULE ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to remove policy rule" });
  }
};

export const activatePolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await activatePolicy(id);
    res.json({ success: true, message: "Policy activated successfully", data });
  } catch (error: any) {
    console.error("ACTIVATE POLICY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to activate policy" });
  }
};

export const deactivatePolicyController = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const data = await deactivatePolicy(id);
    res.json({ success: true, message: "Policy deactivated successfully", data });
  } catch (error: any) {
    console.error("DEACTIVATE POLICY ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to deactivate policy" });
  }
};
