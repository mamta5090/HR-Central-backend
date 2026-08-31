import type {
  Request,
  Response,
} from "express";

import prisma from "../config/prisma.js";

import {
  generateEmployeeLoginId,
} from "../utils/generateLoginId.js";

import {
  sendEmployeeLoginIdEmail,
} from "../services/email.service.js";

/* =========================================================
   CREATE EMPLOYEE
========================================================= */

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

    console.log(
      "CREATE EMPLOYEE BODY:",
      req.body
    );

    /* =====================================================
       VALIDATION
    ===================================================== */

    if (!name || !email) {
      res.status(400).json({
        success: false,
        message:
          "Name and email are required",
      });

      return;
    }

    const normalizedEmail =
      email.trim().toLowerCase();

    /* =====================================================
       CHECK EMAIL
    ===================================================== */

    const existingUser =
      await prisma.user.findUnique({
        where: {
          email: normalizedEmail,
        },
      });

    if (existingUser) {
      res.status(409).json({
        success: false,
        message:
          "Email already exists",
      });

      return;
    }

    /* =====================================================
       CHECK DEPARTMENT
    ===================================================== */

    if (departmentId) {
      const department =
        await prisma.department.findUnique({
          where: {
            id: departmentId,
          },
        });

      if (!department) {
        res.status(404).json({
          success: false,
          message:
            "Department not found",
        });

        return;
      }
    }

    /* =====================================================
       CHECK DESIGNATION
    ===================================================== */

    if (designationId) {
      const designation =
        await prisma.designation.findUnique({
          where: {
            id: designationId,
          },
        });

      if (!designation) {
        res.status(404).json({
          success: false,
          message:
            "Designation not found",
        });

        return;
      }
    }

    /* =====================================================
       GENERATE LOGIN ID
    ===================================================== */

    const loginId =
      await generateEmployeeLoginId();

    console.log(
      "Generated Login ID:",
      loginId
    );

    /* =====================================================
       CREATE USER
    ===================================================== */

    /*
      We don't generate a temporary password
      here.

      Employee will set their password
      during first login.
    */

    const employee =
      await prisma.user.create({
        data: {
          name: name.trim(),

          email: normalizedEmail,

          loginId,

          /*
           * This is only a placeholder.
           * Employee cannot login successfully
           * until passwordSet becomes true.
           *
           * Better approach is to use a random
           * unusable hash here.
           */
          password: "",

          role: "EMPLOYEE",

          phone:
            phone?.trim() || null,

          departmentId:
            departmentId || null,

          designationId:
            designationId || null,

          joiningDate: joiningDate
            ? new Date(joiningDate)
            : null,

          location:
            location?.trim() || null,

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
          profileCompleted: true,
          status: true,
          createdAt: true,
        },
      });

    /* =====================================================
       SEND LOGIN ID EMAIL
    ===================================================== */

    let emailSent = true;

    try {
      await sendEmployeeLoginIdEmail({
        name: employee.name,
        email: employee.email,
        loginId: employee.loginId,
      });

      console.log(
        `Login ID email sent to ${employee.email}`
      );
    } catch (emailError) {
      emailSent = false;

      console.error(
        "Employee created but email failed:",
        emailError
      );
    }

    /* =====================================================
       AUTO-INITIALIZE LEAVE BALANCES
    ===================================================== */

    try {
      const currentYear = new Date().getFullYear();

      const activePolicies = await prisma.leavePolicy.findMany({
        where: { isActive: true, year: currentYear },
        include: {
          rules: true,
          assignments: true,
        },
      });

      for (const policy of activePolicies) {
        let appliesToEmployee = false;

        for (const assignment of policy.assignments) {
          if (assignment.type === "ALL_EMPLOYEES") {
            appliesToEmployee = true;
            break;
          }
          if (assignment.type === "EMPLOYEE" && assignment.employeeId === employee.id) {
            appliesToEmployee = true;
            break;
          }
          if (assignment.type === "DEPARTMENT" && assignment.departmentId === employee.departmentId) {
            appliesToEmployee = true;
            break;
          }
          if (assignment.type === "DESIGNATION" && assignment.designationId === employee.designationId) {
            appliesToEmployee = true;
            break;
          }
        }

        if (appliesToEmployee) {
          for (const rule of policy.rules) {
            const allocation = Number(rule.allocation);

            const existing = await prisma.employeeLeaveBalance.findUnique({
              where: {
                employeeId_leaveTypeId_year: {
                  employeeId: employee.id,
                  leaveTypeId: rule.leaveTypeId,
                  year: currentYear,
                },
              },
            });

            if (!existing) {
              await prisma.employeeLeaveBalance.create({
                data: {
                  employeeId: employee.id,
                  leaveTypeId: rule.leaveTypeId,
                  year: currentYear,
                  allocated: allocation,
                  remaining: allocation,
                },
              });
            }
          }
        }
      }

      console.log(`Leave balances initialized for employee ${employee.name}`);
    } catch (balanceError) {
      console.error("Failed to initialize leave balances for new employee:", balanceError);
    }

    /* =====================================================
       RESPONSE
    ===================================================== */

    res.status(201).json({
      success: true,

      message: emailSent
        ? "Employee created and login ID sent successfully"
        : "Employee created but login ID email could not be sent",

      employee,

      emailSent,
    });

  } catch (error) {
    console.error(
      "❌ Create employee error:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Failed to create employee",
      error:
        error instanceof Error
          ? error.message
          : String(error),
    });
  }
};