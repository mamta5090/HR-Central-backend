import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import { getDashboardSummaryController } from "../controllers/dashboard.controller.js";

const router = Router();

router.use(authenticate);
router.get("/summary", authorize("ADMIN", "HR"), getDashboardSummaryController);

export default router;
