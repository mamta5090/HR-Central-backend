import type { Request, Response } from "express";
import {
  initializeBalances,
  getEmployeeBalances,
  getAllBalances,
} from "../services/leaveBalance.service.js";

export const initializeBalancesController = async (req: Request, res: Response): Promise<void> => {
  try {
    const policyId = req.params.policyId as string;
    const result = await initializeBalances(policyId);
    res.json({ success: true, message: "Balances initialized successfully", data: result });
  } catch (error: any) {
    console.error("INITIALIZE BALANCES ERROR:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to initialize balances" });
  }
};

export const getMyBalancesController = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = req.user?.id;
    const year = Number(req.query.year) || new Date().getFullYear();

    if (!employeeId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const data = await getEmployeeBalances(employeeId, year);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET MY BALANCES ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch balances" });
  }
};

export const getAllBalancesController = async (req: Request, res: Response): Promise<void> => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const data = await getAllBalances(year);
    res.json({ success: true, data });
  } catch (error) {
    console.error("GET ALL BALANCES ERROR:", error);
    res.status(500).json({ success: false, message: "Failed to fetch balances" });
  }
};
