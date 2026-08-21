import type { Request, Response } from "express";
import prisma from "../config/prisma.js";

export const createDepartment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { name, description } = req.body;

    // Validation
    if (!name || !name.trim()) {
      res.status(400).json({
        success: false,
        message: "Department name is required",
      });
      return;
    }

    const departmentName = name.trim();

    // Check duplicate department
    const existingDepartment = await prisma.department.findUnique({
      where: {
        name: departmentName,
      },
    });

    if (existingDepartment) {
      res.status(409).json({
        success: false,
        message: "Department already exists",
      });
      return;
    }

    // Create department
    const department = await prisma.department.create({
      data: {
        name: departmentName,
        description: description?.trim() || null,
      },
    });

    res.status(201).json({
      success: true,
      message: "Department created successfully",
      data: department,
    });
  } catch (error) {
    console.error("Create department error:", error);

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getDepartments = async (_req: Request, res: Response): Promise<void> => {
  try {
    const departments = await prisma.department.findMany({
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({
      success: true,
      message: "departments fetched successfully",
      departments,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "internal server error",
    });
  }
};

export const getDepartmentById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const department = await prisma.department.findUnique({
      where: { id },
    });

    if (!department) {
      res.status(404).json({
        success: false,
        message: "department not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      department,
    });
  } catch (error) {
    console.error("Get department error", error);
    res.status(500).json({
      success: false,
      message: "internal server error",
    });
  }
};
export const updateDepartment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { name, description, status } = req.body;

    console.log("UPDATE ID:", id);
    console.log("UPDATE BODY:", req.body);

    if (!id) {
      res.status(400).json({
        success: false,
        message: "Department ID is required",
      });
      return;
    }

    if (!name?.trim()) {
      res.status(400).json({
        success: false,
        message: "Department name is required",
      });
      return;
    }

    const department = await prisma.department.update({
      where: {
        id: id,
      },
      data: {
        name: name.trim(),
        description: description?.trim() || null,

        // Convert frontend string to database boolean
        status: status === "ACTIVE",
      },
    });

    res.status(200).json({
      success: true,
      message: "Department updated successfully",
      department,
    });
  } catch (error) {
    console.error("❌ UPDATE DEPARTMENT ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update department",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
export const deleteDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const department = await prisma.department.delete({
      where: { id },
    });

    res.status(200).json({
      success: true,
      message: "department deleted successfully",
      department,
    });
  } catch (error) {
    console.error("Delete department error", error);
    res.status(500).json({
      success: false,
      message: "internal server error",
    });
  }
};

export const getDepartmentEmployees = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    const department = await prisma.department.findUnique({
      where: { id },
    });

    if (!department) {
      res.status(404).json({
        success: false,
        message: "department not found",
      });
      return;
    }

    const employees = await prisma.user.findMany({
      where: { departmentId: id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    res.status(200).json({
      success: true,
      employees,
    });
  } catch (error) {
    console.error("Get department employees error", error);
    res.status(500).json({
      success: false,
      message: "internal server error",
    });
  }
};
