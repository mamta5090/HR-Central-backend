import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createLeaveTypeController,
  getLeaveTypesController,
  getActiveLeaveTypesController,
  getLeaveTypeController,
  updateLeaveTypeController,
  deactivateLeaveTypeController,
  activateLeaveTypeController,
} from "../controllers/leaveType.controller.js";

const router = Router();

router.use(authenticate);

router.post("/types", authorize("ADMIN", "HR"), createLeaveTypeController);
router.get("/types", authorize("ADMIN", "HR"), getLeaveTypesController);
router.get("/types/active", authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"), getActiveLeaveTypesController);
router.get("/types/:id", authorize("ADMIN", "HR"), getLeaveTypeController);
router.put("/types/:id", authorize("ADMIN", "HR"), updateLeaveTypeController);
router.patch("/types/:id/deactivate", authorize("ADMIN", "HR"), deactivateLeaveTypeController);
router.patch("/types/:id/activate", authorize("ADMIN", "HR"), activateLeaveTypeController);

export default router;
