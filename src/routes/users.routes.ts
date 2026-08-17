import { Router } from "express";
import prisma from "../config/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.get(
  "/",
  authenticate,
  authorize("ADMIN", "HR"),
  async (_req, res) => {
    const users = await prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ users });
  }
);

export default router;
