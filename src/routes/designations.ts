import { Router } from "express";
import { createDesignation, getDesignations } from "../controllers/designations.js";


const router = Router();

router.post("/", createDesignation);
router.get("/", getDesignations);

export default router;
