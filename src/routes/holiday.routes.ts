import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createHolidayController,
  getHolidaysController,
  getHolidayController,
  updateHolidayController,
  deleteHolidayController,
} from "../controllers/holiday.controller.js";

const router = Router();

router.use(authenticate);

router.post("/", authorize("ADMIN"), createHolidayController);
router.get("/", authorize("ADMIN", "EMPLOYEE"), getHolidaysController);
router.get("/:id", authorize("ADMIN", "EMPLOYEE"), getHolidayController);
router.put("/:id", authorize("ADMIN"), updateHolidayController);
router.delete("/:id", authorize("ADMIN"), deleteHolidayController);

export default router;
