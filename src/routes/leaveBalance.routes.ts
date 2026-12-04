import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  initializeBalancesController,
  getMyBalancesController,
  getAllBalancesController,
} from "../controllers/leaveBalance.controller.js";

const router = Router();

router.use(authenticate);

router.post("/balances/initialize/:policyId", authorize("ADMIN", "HR"), initializeBalancesController);
router.get("/balances/my", authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"), getMyBalancesController);
router.get("/balances", authorize("ADMIN", "HR"), getAllBalancesController);

export default router;
