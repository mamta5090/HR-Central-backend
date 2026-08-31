import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import config from "../config/index.js";

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }

    const token = header.split(" ")[1];
    const payload = jwt.verify(token, config.jwt.secret) as { userId: string; role: string };

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, name: true, email: true, role: true, status: true },
    });

    if (!user || !user.status) {
      res.status(401).json({ message: "Invalid or inactive account" });
      return;
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

export const authorize = (...roles: string[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        message: "Authentication required",
      });
      return;
    }

    const userRole = String(req.user.role).toUpperCase();

    const hasPermission = roles.some(
      (role) => String(role).toUpperCase() === userRole
    );

    if (!hasPermission) {
      console.log("❌ Authorization failed:", {
        userId: req.user.id,
        userRole: req.user.role,
        allowedRoles: roles,
      });

      res.status(403).json({
        message: "Insufficient permissions",
      });
      return;
    }

    next();
  };
};