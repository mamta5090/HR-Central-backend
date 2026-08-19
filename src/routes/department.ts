import { Router } from "express";

import {
  createDepartment,
  getDepartments,
  getDepartmentById,
  updateDepartment,
  deleteDepartment,
  getDepartmentEmployees,
} from "../controllers/department.controller.js";

const router = Router();

router.post("/", createDepartment);
router.get("/", getDepartments);
router.get("/get-department/:id", getDepartmentById);
router.get("/:id/employees", getDepartmentEmployees);
router.put("/:id", updateDepartment);
router.delete("/:id", deleteDepartment);

export default router;
