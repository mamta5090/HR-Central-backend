import type { Request, Response } from "express";
import {
  assignEmployeeSalary,
  assertPayrollRole,
  createSalaryStructure,
  generateMonthlyPayroll,
  getEmployeeSalaryHistory,
  getMyPayrollRecords,
  getPayrollHistory,
  getPayrollRecordForPayslip,
  getPayrollReport,
  getPayrollSettings,
  listPayrollEmployees,
  listPayrollRecords,
  listSalaryStructures,
  markPayrollRecordPaid,
  PayrollServiceError,
  processPayrollRecord,
  updatePayrollRecord,
  updatePayrollSettings,
  updateSalaryStructure,
} from "../services/payroll.service.js";
import { generatePayslipPdf } from "../services/payslipPdf.service.js";

const actorFromRequest = (req: Request) =>
  req.user ? { id: req.user.id, role: req.user.role } : null;

const sendError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof PayrollServiceError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  console.error(fallback, error);
  res.status(500).json({ success: false, message: fallback });
};

const queryString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const queryNumber = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new PayrollServiceError("Year and month filters must be integers.", 400);
  }
  return parsed;
};

const requireActor = (req: Request, res: Response) => {
  const actor = actorFromRequest(req);
  if (!actor) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return null;
  }
  return actor;
};

const requirePayrollActor = (req: Request, res: Response) => {
  const actor = requireActor(req, res);
  if (!actor) return null;
  try {
    assertPayrollRole(actor);
    return actor;
  } catch (error) {
    sendError(res, error, "You do not have permission to manage payroll.");
    return null;
  }
};

const validAmountFields = (
  body: Record<string, unknown>,
  fields: string[]
) => {
  for (const field of fields) {
    if (body[field] !== undefined && body[field] !== null && body[field] !== "") {
      if (!Number.isFinite(Number(body[field]))) {
        return `${field} must be a valid number.`;
      }
    }
  }
  return null;
};

const salaryAmountFields = [
  "basicSalary",
  "hra",
  "allowances",
  "monthlyBonus",
  "otherDeductions",
  "pfRate",
  "professionalTax",
];

export const getPayrollSettingsController = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await getPayrollSettings() });
  } catch (error) {
    sendError(res, error, "Could not load payroll settings.");
  }
};

export const updatePayrollSettingsController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    const body = req.body ?? {};
    for (const field of ["companyName", "companyAddress", "taxRegistrationId", "currencyCode"]) {
      if (
        body[field] !== undefined &&
        body[field] !== null &&
        typeof body[field] !== "string"
      ) {
        res.status(400).json({ success: false, message: `${field} must be a string.` });
        return;
      }
    }
    if (
      body.weeklyOffDays !== undefined &&
      (!Array.isArray(body.weeklyOffDays) ||
        body.weeklyOffDays.some((day: unknown) => typeof day !== "number"))
    ) {
      res.status(400).json({ success: false, message: "weeklyOffDays must be an array of weekday numbers." });
      return;
    }
    const data = await updatePayrollSettings(actor.id, body);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not update payroll settings.");
  }
};

export const getSalaryStructuresController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({ success: true, data: await listSalaryStructures() });
  } catch (error) {
    sendError(res, error, "Could not load salary structures.");
  }
};

export const createSalaryStructureController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    const body = req.body ?? {};
    if (typeof body.name !== "string" || body.name.trim() === "") {
      res.status(400).json({ success: false, message: "A salary structure name is required." });
      return;
    }
    const amountError = validAmountFields(body, salaryAmountFields);
    if (amountError) {
      res.status(400).json({ success: false, message: amountError });
      return;
    }
    if (body.description !== undefined && body.description !== null && typeof body.description !== "string") {
      res.status(400).json({ success: false, message: "description must be a string." });
      return;
    }
    const data = await createSalaryStructure(actor.id, body);
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not create salary structure.");
  }
};

export const updateSalaryStructureController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    const body = req.body ?? {};
    const amountError = validAmountFields(body, salaryAmountFields);
    if (amountError) {
      res.status(400).json({ success: false, message: amountError });
      return;
    }
    if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
      res.status(400).json({ success: false, message: "isActive must be a boolean." });
      return;
    }
    if (
      body.name !== undefined && typeof body.name !== "string" ||
      body.description !== undefined && body.description !== null && typeof body.description !== "string"
    ) {
      res.status(400).json({ success: false, message: "Invalid salary structure details." });
      return;
    }
    const data = await updateSalaryStructure(req.params.id as string, body);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not update salary structure.");
  }
};

export const getPayrollEmployeesController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({
      success: true,
      data: await listPayrollEmployees({
        search: queryString(req.query.search),
        departmentId: queryString(req.query.departmentId),
      }),
    });
  } catch (error) {
    sendError(res, error, "Could not load payroll employees.");
  }
};

export const getEmployeeSalaryHistoryController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({ success: true, data: await getEmployeeSalaryHistory(req.params.employeeId as string) });
  } catch (error) {
    sendError(res, error, "Could not load salary history.");
  }
};

export const assignEmployeeSalaryController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    const body = req.body ?? {};
    if (typeof body.salaryStructureId !== "string" || typeof body.effectiveFrom !== "string") {
      res.status(400).json({ success: false, message: "salaryStructureId and effectiveFrom are required." });
      return;
    }
    if (body.revisionReason !== undefined && typeof body.revisionReason !== "string") {
      res.status(400).json({ success: false, message: "revisionReason must be a string." });
      return;
    }
    const amountError = validAmountFields(body, salaryAmountFields);
    if (amountError) {
      res.status(400).json({ success: false, message: amountError });
      return;
    }
    const data = await assignEmployeeSalary(
      actor.id,
      req.params.employeeId as string,
      body
    );
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not assign employee salary.");
  }
};

const payrollFilters = (req: Request) => ({
  year: queryNumber(req.query.year),
  month: queryNumber(req.query.month),
  employeeId: queryString(req.query.employeeId),
  departmentId: queryString(req.query.departmentId),
  status: queryString(req.query.status),
  search: queryString(req.query.search),
});

export const getPayrollRecordsController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({ success: true, data: await listPayrollRecords(payrollFilters(req)) });
  } catch (error) {
    sendError(res, error, "Could not load payroll records.");
  }
};

export const getPayrollReportController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({ success: true, data: await getPayrollReport(payrollFilters(req)) });
  } catch (error) {
    sendError(res, error, "Could not load payroll summary.");
  }
};

export const generatePayrollController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    const { year, month } = req.body ?? {};
    const data = await generateMonthlyPayroll(actor.id, Number(year), Number(month));
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not generate payroll.");
  }
};

export const updatePayrollRecordController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    const body = req.body ?? {};
    const editableFields = [
      "basicSalary",
      "hra",
      "allowances",
      "bonus",
      "pfDeduction",
      "professionalTax",
      "otherDeductions",
      "unpaidLeaveDeduction",
      "attendanceDeduction",
    ];
    const amountError = validAmountFields(body, editableFields);
    if (amountError) {
      res.status(400).json({ success: false, message: amountError });
      return;
    }
    if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") {
      res.status(400).json({ success: false, message: "notes must be a string." });
      return;
    }
    const data = await updatePayrollRecord(actor.id, req.params.id as string, body);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not update payroll record.");
  }
};

export const processPayrollRecordController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    res.json({ success: true, data: await processPayrollRecord(actor.id, req.params.id as string) });
  } catch (error) {
    sendError(res, error, "Could not process payroll record.");
  }
};

export const markPayrollPaidController = async (req: Request, res: Response) => {
  try {
    const actor = requirePayrollActor(req, res);
    if (!actor) return;
    res.json({ success: true, data: await markPayrollRecordPaid(actor.id, req.params.id as string) });
  } catch (error) {
    sendError(res, error, "Could not mark payroll as paid.");
  }
};

export const getMyPayrollRecordsController = async (req: Request, res: Response) => {
  try {
    if (req.user?.role !== "EMPLOYEE") {
      res.status(403).json({ success: false, message: "Employee access only." });
      return;
    }
    res.json({ success: true, data: await getMyPayrollRecords(req.user.id) });
  } catch (error) {
    sendError(res, error, "Could not load your payslips.");
  }
};

export const getPayrollHistoryController = async (req: Request, res: Response) => {
  try {
    if (!requirePayrollActor(req, res)) return;
    res.json({ success: true, data: await getPayrollHistory(req.params.id as string) });
  } catch (error) {
    sendError(res, error, "Could not load payroll history.");
  }
};

export const getPayslipController = async (req: Request, res: Response) => {
  try {
    const actor = requireActor(req, res);
    if (!actor) return;
    const record = await getPayrollRecordForPayslip(req.params.id as string, actor);
    const pdf = generatePayslipPdf(record);
    res
      .status(200)
      .type("application/pdf")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="payslip-${record.year}-${String(record.month).padStart(2, "0")}.pdf"`
      )
      .send(pdf);
  } catch (error) {
    sendError(res, error, "Could not generate payslip.");
  }
};
