import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  assignPolicyController,
  getPolicyAssignmentsController,
  removeAssignmentController,
  getEmployeesForAssignmentController,
} from "../controllers/policyAssignment.controller.js";

const router = Router();

router.use(authenticate);
router.use(authorize("ADMIN", "HR"));

router.post("/assignments", assignPolicyController);
router.get("/assignments/employees", getEmployeesForAssignmentController);
router.get("/assignments/:policyId", getPolicyAssignmentsController);
router.delete("/assignments/:id", removeAssignmentController);

export default router;
