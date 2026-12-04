import { Router } from "express";

import {
  createDepartment,
  getDepartments,
  getDepartmentById,
  updateDepartment,
  deleteDepartment,
  getDepartmentEmployees,
} from "../controllers/department.controller.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);

router.get("/", getDepartments);
router.get("/get-department/:id", getDepartmentById);
router.get("/:id/employees", authorize("ADMIN", "HR"), getDepartmentEmployees);
router.post("/", authorize("ADMIN", "HR"), createDepartment);
router.put("/:id", authorize("ADMIN", "HR"), updateDepartment);
router.delete("/:id", authorize("ADMIN", "HR"), deleteDepartment);

export default router;
