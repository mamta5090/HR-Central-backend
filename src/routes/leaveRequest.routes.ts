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
} from "../controllers/leaveRequest.controller.js";

const router = Router();

router.use(authenticate);

router.post("/requests", authorize("EMPLOYEE", "ADMIN"), applyLeaveController);
router.get("/requests/my", authorize("EMPLOYEE"), getMyLeaveRequestsController);
router.patch("/requests/:id/cancel", authorize("EMPLOYEE"), cancelLeaveController);
router.get("/requests", authorize("ADMIN"), getAllLeaveRequestsController);
router.get("/requests/:id", authorize("ADMIN"), getLeaveRequestController);
router.patch("/requests/:id/approve", authorize("ADMIN"), approveLeaveController);
router.patch("/requests/:id/reject", authorize("ADMIN"), rejectLeaveController);

export default router;
