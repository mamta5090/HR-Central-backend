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

router.post("/types", authorize("ADMIN"), createLeaveTypeController);
router.get("/types", authorize("ADMIN"), getLeaveTypesController);
router.get("/types/active", authorize("ADMIN", "EMPLOYEE"), getActiveLeaveTypesController);
router.get("/types/:id", authorize("ADMIN"), getLeaveTypeController);
router.put("/types/:id", authorize("ADMIN"), updateLeaveTypeController);
router.patch("/types/:id/deactivate", authorize("ADMIN"), deactivateLeaveTypeController);
router.patch("/types/:id/activate", authorize("ADMIN"), activateLeaveTypeController);

export default router;
