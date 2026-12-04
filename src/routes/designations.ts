import { Router } from "express";
import {
  createDesignation,
  deleteDesignation,
  getDesignationById,
  getDesignations,
  updateDesignation,
} from "../controllers/designations.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);

router.get("/", getDesignations);
router.get("/:id", getDesignationById);
router.post("/", authorize("ADMIN", "HR"), createDesignation);
router.put("/:id", authorize("ADMIN", "HR"), updateDesignation);
router.delete("/:id", authorize("ADMIN", "HR"), deleteDesignation);

export default router;
