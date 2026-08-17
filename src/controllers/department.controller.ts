import type { Request, Response } from "express";
import prisma from "../config/prisma.js";

export const createDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, description } = req.body;

    if (!name) {
      res.status(400).json({
        success: false,
        message: "department name is required",
      });
      return;
    }

    const existingDepartment = await prisma.department.findUnique({
      where: { name },
    });

    if (existingDepartment) {
      res.status(409).json({
        success: false,
        message: "department already exists",
      });
      return;
    }

    const department = await prisma.department.create({
      data: { name, description },
    });

    res.status(201).json({
      success: true,
      message: "department created successfully",
      data: department,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "internal server error",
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

export const updateDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { name, description, status } = req.body;

    const department = await prisma.department.update({
      where: { id },
      data: { name, description, status },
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
      message: "department updated successfully",
      department,
    });
  } catch (error) {
    console.error("Update department error", error);
    res.status(500).json({
      success: false,
      message: "internal server error",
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
