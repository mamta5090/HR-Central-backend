import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import prisma from "../config/prisma.js";
import { generateEmployeeLoginId } from "../utils/generateLoginId.js";

export const createEmployee = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
  const {
  name,
  email,
  phone,
  departmentId,
  designationId,
  joiningDate,
  location,
  employmentType,
} = req.body;

console.log("CREATE EMPLOYEE BODY:", req.body);

    // -----------------------------
    // Validation
    // -----------------------------

    if (!name || !email) {
      res.status(400).json({
        success: false,
        message: "Name and email are required",
      });

      return;
    }

    const normalizedEmail = email
      .trim()
      .toLowerCase();

    // -----------------------------
    // Check email
    // -----------------------------

    const existingUser =
      await prisma.user.findUnique({
        where: {
          email: normalizedEmail,
        },
      });

    if (existingUser) {
      res.status(409).json({
        success: false,
        message: "Email already exists",
      });

      return;
    }

    // -----------------------------
    // Generate Login ID
    // -----------------------------

    const loginId =
      await generateEmployeeLoginId();

    // -----------------------------
    // Temporary password
    // -----------------------------

    // Employee will set password
    // during first login.

    const temporaryPassword =
      "Temp@123";

    const hashedPassword =
      await bcrypt.hash(
        temporaryPassword,
        10
      );

    // -----------------------------
    // Create User
    // -----------------------------

    const employee =
      await prisma.user.create({
        data: {
          name: name.trim(),

          email: normalizedEmail,

          loginId,

          password: hashedPassword,

          role: "EMPLOYEE",

          phone: phone || null,

          departmentId:
            departmentId || null,

          designationId:
            designationId || null,

          joiningDate: joiningDate
            ? new Date(joiningDate)
            : null,

          location:
            location || null,

          employmentType:
            employmentType || null,

          passwordSet: false,

          profileCompleted: false,

          status: true,
        },

        select: {
          id: true,
          name: true,
          email: true,
          loginId: true,
          role: true,
          phone: true,
          departmentId: true,
          designationId: true,
          joiningDate: true,
          location: true,
          employmentType: true,
          passwordSet: true,
          status: true,
          createdAt: true,
        },
      });

    // -----------------------------
    // Response
    // -----------------------------

    res.status(201).json({
      success: true,

      message:
        "Employee created successfully",

      employee,

      // You can remove this later
      // if you don't want to return
      // temporary password.
      temporaryPassword,
    });
  } catch (error) {
  console.error("❌ Create employee error:", error);

  res.status(500).json({
    success: false,
    message: "Failed to create employee",
    error: error instanceof Error
      ? error.message
      : String(error),
  });
}
}