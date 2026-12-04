import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  applyLeaveController,
  getMyLeaveRequestsController,
  getAllLeaveRequestsController,
  getLeaveRequestController,
  approveLeaveController,
  rejectLeaveController,
  cancelLeaveController,
  getLeaveReportController,
} from "../controllers/leaveRequest.controller.js";

const router = Router();

router.use(authenticate);

router.post("/requests", authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"), applyLeaveController);
router.get("/requests/my", authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"), getMyLeaveRequestsController);
router.patch("/requests/:id/cancel", authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"), cancelLeaveController);
router.get("/requests/reports", authorize("ADMIN", "HR", "MANAGER"), getLeaveReportController);
router.get("/requests", authorize("ADMIN", "HR", "MANAGER"), getAllLeaveRequestsController);
router.get("/requests/:id", authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"), getLeaveRequestController);
router.patch("/requests/:id/approve", authorize("ADMIN", "HR", "MANAGER"), approveLeaveController);
router.patch("/requests/:id/reject", authorize("ADMIN", "HR", "MANAGER"), rejectLeaveController);

export default router;
