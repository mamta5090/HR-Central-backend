import type { Request, Response } from "express";
import prisma from "../config/prisma.js";

const isManagement = (req: Request) =>
  req.user?.role === "ADMIN" || req.user?.role === "HR";

const getStatusFilter = (req: Request): boolean | undefined => {
  const status = String(req.query.status || "").toUpperCase();
  if (!isManagement(req)) return true;
  if (status === "ACTIVE") return true;
  if (status === "INACTIVE") return false;
  return undefined;
};

const isValidStatusFilter = (req: Request) => {
  const status = String(req.query.status || "").toUpperCase();
  return !status || status === "ACTIVE" || status === "INACTIVE";
};

const errorCode = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  return typeof error.code === "string" ? error.code : undefined;
};

const parseDesignationInput = (
  req: Request,
  res: Response
): { name?: string; description?: string | null; departmentId?: string | null; status?: boolean } | null => {
  const body = req.body as Record<string, unknown>;
  const data: {
    name?: string;
    description?: string | null;
    departmentId?: string | null;
    status?: boolean;
  } = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      res.status(400).json({ success: false, message: "Designation name must be between 2 and 100 characters" });
      return null;
    }
    data.name = body.name.trim();
  }
  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") {
      res.status(400).json({ success: false, message: "Description must be text" });
      return null;
    }
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (description.length > 500) {
      res.status(400).json({ success: false, message: "Description cannot exceed 500 characters" });
      return null;
    }
    data.description = description || null;
  }
  if (body.departmentId !== undefined) {
    if (body.departmentId !== null && typeof body.departmentId !== "string") {
      res.status(400).json({ success: false, message: "Invalid department" });
      return null;
    }
    data.departmentId = typeof body.departmentId === "string" && body.departmentId
      ? body.departmentId
      : null;
  }
  if (body.status !== undefined) {
    if (typeof body.status === "boolean") {
      data.status = body.status;
    } else if (body.status === "ACTIVE" || body.status === "INACTIVE") {
      data.status = body.status === "ACTIVE";
    } else {
      res.status(400).json({ success: false, message: "Status must be ACTIVE or INACTIVE" });
      return null;
    }
  }
  return data;
};

const validateDepartment = async (departmentId: string | null | undefined) => {
  if (!departmentId) return true;
  const department = await prisma.department.findFirst({
    where: { id: departmentId, status: true },
    select: { id: true },
  });
  return Boolean(department);
};

export const createDesignation = async (req: Request, res: Response): Promise<void> => {
  const data = parseDesignationInput(req, res);
  if (!data) return;
  if (!data.name) {
    res.status(400).json({ success: false, message: "Designation name is required" });
    return;
  }
  try {
    if (!(await validateDepartment(data.departmentId))) {
      res.status(400).json({ success: false, message: "Select an active department" });
      return;
    }
    const duplicate = await prisma.designation.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        departmentId: data.departmentId ?? null,
      },
      select: { id: true },
    });
    if (duplicate) {
      res.status(409).json({ success: false, message: "A designation with this name already exists in this department" });
      return;
    }
    const designation = await prisma.designation.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        departmentId: data.departmentId ?? null,
        status: data.status ?? true,
      },
      include: {
        department: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
    });
    res.status(201).json({ success: true, message: "Designation created successfully", designation });
  } catch (error) {
    console.error("Create designation failed:", error);
    if (errorCode(error) === "P2002") {
      res.status(409).json({ success: false, message: "A designation with this name already exists in this department" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to create designation" });
  }
};

export const getDesignations = async (req: Request, res: Response): Promise<void> => {
  if (!isValidStatusFilter(req)) {
    res.status(400).json({ success: false, message: "Status must be ACTIVE or INACTIVE" });
    return;
  }
  const search = String(req.query.search || "").trim();
  const departmentId = String(req.query.departmentId || "").trim();
  const status = getStatusFilter(req);

  try {
    const designations = await prisma.designation.findMany({
      where: {
        ...(status === undefined ? {} : { status }),
        ...(departmentId ? { departmentId } : {}),
        AND: [
          ...(search
            ? [{
                OR: [
                  { name: { contains: search, mode: "insensitive" as const } },
                  { description: { contains: search, mode: "insensitive" as const } },
                ],
              }]
            : []),
          ...(!isManagement(req)
            ? [{
                OR: [
                  { departmentId: null },
                  { department: { is: { status: true } } },
                ],
              }]
            : []),
        ],
      },
      include: {
        department: { select: { id: true, name: true, status: true } },
        _count: { select: { users: true } },
      },
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
    });
    res.json({ success: true, designations });
  } catch (error) {
    console.error("List designations failed:", error);
    res.status(500).json({ success: false, message: "Failed to load designations" });
  }
};

export const getDesignationById = async (req: Request, res: Response): Promise<void> => {
  try {
    const designation = await prisma.designation.findUnique({
      where: { id: String(req.params.id) },
      include: {
        department: { select: { id: true, name: true, status: true } },
        _count: { select: { users: true } },
      },
    });
    if (!designation || (!isManagement(req) && !designation.status)) {
      res.status(404).json({ success: false, message: "Designation not found" });
      return;
    }
    res.json({ success: true, designation });
  } catch (error) {
    console.error("Get designation failed:", error);
    res.status(500).json({ success: false, message: "Failed to load designation" });
  }
};

export const updateDesignation = async (req: Request, res: Response): Promise<void> => {
  const data = parseDesignationInput(req, res);
  if (!data) return;
  if (!Object.keys(data).length) {
    res.status(400).json({ success: false, message: "Provide at least one designation field to update" });
    return;
  }
  try {
    const id = String(req.params.id);
    const existing = await prisma.designation.findUnique({
      where: { id },
      select: { id: true, departmentId: true },
    });
    if (!existing) {
      res.status(404).json({ success: false, message: "Designation not found" });
      return;
    }
    const departmentChanged = data.departmentId !== undefined &&
      data.departmentId !== existing.departmentId;
    const activating = data.status === true;
    if (
      (departmentChanged || activating) &&
      !(await validateDepartment(
        data.departmentId === undefined ? existing.departmentId : data.departmentId
      ))
    ) {
      res.status(400).json({ success: false, message: "Select an active department" });
      return;
    }
    if (data.name) {
      const departmentId = data.departmentId === undefined ? existing.departmentId : data.departmentId;
      const duplicate = await prisma.designation.findFirst({
        where: {
          id: { not: id },
          departmentId: departmentId ?? null,
          name: { equals: data.name, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate) {
        res.status(409).json({ success: false, message: "A designation with this name already exists in this department" });
        return;
      }
    }
    const designation = await prisma.designation.update({
      where: { id },
      data,
      include: {
        department: { select: { id: true, name: true, status: true } },
        _count: { select: { users: true } },
      },
    });
    res.json({ success: true, message: "Designation updated successfully", designation });
  } catch (error) {
    console.error("Update designation failed:", error);
    if (errorCode(error) === "P2002") {
      res.status(409).json({ success: false, message: "A designation with this name already exists in this department" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to update designation" });
  }
};

export const deleteDesignation = async (req: Request, res: Response): Promise<void> => {
  try {
    const designation = await prisma.designation.update({
      where: { id: String(req.params.id) },
      data: { status: false },
    });
    res.json({ success: true, message: "Designation deactivated successfully", designation });
  } catch (error) {
    console.error("Deactivate designation failed:", error);
    if (errorCode(error) === "P2025") {
      res.status(404).json({ success: false, message: "Designation not found" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to deactivate designation" });
  }
};
