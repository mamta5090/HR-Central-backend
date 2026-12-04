import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  assignEmployeeSalaryController,
  createSalaryStructureController,
  generatePayrollController,
  getEmployeeSalaryHistoryController,
  getMyPayrollRecordsController,
  getPayrollHistoryController,
  getPayrollRecordsController,
  getPayrollReportController,
  getPayrollSettingsController,
  getPayslipController,
  getPayrollEmployeesController,
  getSalaryStructuresController,
  markPayrollPaidController,
  processPayrollRecordController,
  updatePayrollRecordController,
  updatePayrollSettingsController,
  updateSalaryStructureController,
} from "../controllers/payroll.controller.js";

const router = Router();

router.use(authenticate);

router.get("/settings", authorize("ADMIN", "HR"), getPayrollSettingsController);
router.put("/settings", authorize("ADMIN", "HR"), updatePayrollSettingsController);

router.get("/structures", authorize("ADMIN", "HR"), getSalaryStructuresController);
router.post("/structures", authorize("ADMIN", "HR"), createSalaryStructureController);
router.patch("/structures/:id", authorize("ADMIN", "HR"), updateSalaryStructureController);

router.get("/employees", authorize("ADMIN", "HR"), getPayrollEmployeesController);
router.get(
  "/employees/:employeeId/salaries",
  authorize("ADMIN", "HR"),
  getEmployeeSalaryHistoryController
);
router.post(
  "/employees/:employeeId/salaries",
  authorize("ADMIN", "HR"),
  assignEmployeeSalaryController
);

router.get("/my/records", authorize("EMPLOYEE"), getMyPayrollRecordsController);
router.get(
  "/my/records/:id/payslip",
  authorize("EMPLOYEE"),
  getPayslipController
);

router.get("/reports/monthly", authorize("ADMIN", "HR"), getPayrollReportController);
router.get("/records", authorize("ADMIN", "HR"), getPayrollRecordsController);
router.post("/records/generate", authorize("ADMIN", "HR"), generatePayrollController);
router.patch("/records/:id", authorize("ADMIN", "HR"), updatePayrollRecordController);
router.patch(
  "/records/:id/process",
  authorize("ADMIN", "HR"),
  processPayrollRecordController
);
router.patch(
  "/records/:id/paid",
  authorize("ADMIN", "HR"),
  markPayrollPaidController
);
router.get("/records/:id/history", authorize("ADMIN", "HR"), getPayrollHistoryController);
router.get(
  "/records/:id/payslip",
  authorize("ADMIN", "HR"),
  getPayslipController
);

export default router;
