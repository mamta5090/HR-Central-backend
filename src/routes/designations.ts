import { Router } from "express";
import { createDesignation, deleteDesignation, getDesignations, updateDesignation } from "../controllers/designations.js";


const router = Router();

router.post("/", createDesignation);
router.get("/", getDesignations);
router.put("/:id", updateDesignation);
router.delete("/:id", deleteDesignation);

export default router;
