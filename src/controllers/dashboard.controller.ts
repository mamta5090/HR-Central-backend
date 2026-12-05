import type { Request, Response } from "express";
import { getDashboardSummary } from "../services/dashboard.service.js";

const queryInteger = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
};

export const getDashboardSummaryController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const summary = await getDashboardSummary({
      year: queryInteger(req.query.year),
      month: queryInteger(req.query.month),
    });
    res.json({ success: true, data: summary });
  } catch (error) {
    console.error("Dashboard summary failed:", error);
    res.status(500).json({
      success: false,
      message: "Could not load dashboard summary.",
    });
  }
};
