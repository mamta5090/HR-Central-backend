import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  checkInController,
  checkOutController,
  createManualAttendanceController,
  getAttendanceListController,
  getDailyAttendanceReportController,
  getMonthlyAttendanceReportController,
  getMyAttendanceController,
  getTeamAttendanceController,
  getTodayAttendanceController,
  updateAttendanceController,
} from "../controllers/attendance.controller.js";

const router = Router();

router.use(authenticate);

router.get("/today", authorize("EMPLOYEE", "MANAGER"), getTodayAttendanceController);
router.get("/me", authorize("EMPLOYEE", "MANAGER"), getMyAttendanceController);
router.post("/check-in", authorize("EMPLOYEE", "MANAGER"), checkInController);
router.post("/check-out", authorize("EMPLOYEE", "MANAGER"), checkOutController);

router.get("/team", authorize("MANAGER"), getTeamAttendanceController);
router.get("/reports/daily", authorize("ADMIN", "HR"), getDailyAttendanceReportController);
router.get("/reports/monthly", authorize("ADMIN", "HR"), getMonthlyAttendanceReportController);
router.get("/", authorize("ADMIN", "HR"), getAttendanceListController);
router.post("/", authorize("ADMIN", "HR"), createManualAttendanceController);
router.put("/:id", authorize("ADMIN", "HR"), updateAttendanceController);

export default router;
