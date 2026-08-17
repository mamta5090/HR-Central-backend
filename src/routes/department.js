import express from "express";

import {
    createDepartment,
    getDepartments,
    getDepartmentById,
    updateDepartment,
    deleteDepartment,
} from "../controllers/department.controller.js";

const router = express.Router();

router.post("/", createDepartment);

router.get("/", getDepartments);

router.get("/get-department/:id", getDepartmentById);

router.put("/:id", updateDepartment);

router.delete("/:id", deleteDepartment);

export default router;
