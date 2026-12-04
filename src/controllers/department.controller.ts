import type { Request, Response } from "express";
import prisma from "../config/prisma.js";

const isManagement = (req: Request) =>
  req.user?.role === "ADMIN" || req.user?.role === "HR";

const getStatusFilter = (
  req: Request
): boolean | undefined => {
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

const normalizeDepartmentInput = (
  req: Request,
  res: Response
): { name?: string; description?: string | null; headId?: string | null; status?: boolean } | null => {
  const body = req.body as Record<string, unknown>;
  const result: {
    name?: string;
    description?: string | null;
    headId?: string | null;
    status?: boolean;
  } = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      res.status(400).json({ success: false, message: "Department name must be between 2 and 100 characters" });
      return null;
    }
    result.name = body.name.trim();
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
    result.description = description || null;
  }
  if (body.headId !== undefined) {
    if (body.headId !== null && typeof body.headId !== "string") {
      res.status(400).json({ success: false, message: "Invalid department head" });
      return null;
    }
    result.headId = typeof body.headId === "string" && body.headId ? body.headId : null;
  }
  if (body.status !== undefined) {
    if (typeof body.status === "boolean") {
      result.status = body.status;
    } else if (body.status === "ACTIVE" || body.status === "INACTIVE") {
      result.status = body.status === "ACTIVE";
    } else {
      res.status(400).json({ success: false, message: "Status must be ACTIVE or INACTIVE" });
      return null;
    }
  }
  return result;
};

const validateHead = async (headId: string | null | undefined) => {
  if (!headId) return true;
  const head = await prisma.user.findFirst({
    where: {
      id: headId,
      status: true,
      role: { in: ["EMPLOYEE", "MANAGER"] },
    },
    select: { id: true },
  });
  return Boolean(head);
};

export const createDepartment = async (req: Request, res: Response): Promise<void> => {
  const data = normalizeDepartmentInput(req, res);
  if (!data) return;
  if (!data.name) {
    res.status(400).json({ success: false, message: "Department name is required" });
    return;
  }

  try {
    if (!(await validateHead(data.headId))) {
      res.status(400).json({ success: false, message: "Department head must be an active employee or manager" });
      return;
    }
    const duplicate = await prisma.department.findFirst({
      where: { name: { equals: data.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) {
      res.status(409).json({ success: false, message: "A department with this name already exists" });
      return;
    }

    const department = await prisma.department.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        headId: data.headId ?? null,
        status: data.status ?? true,
      },
      include: {
        head: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
    });
    res.status(201).json({ success: true, message: "Department created successfully", department });
  } catch (error) {
    console.error("Create department failed:", error);
    if (errorCode(error) === "P2002") {
      res.status(409).json({ success: false, message: "A department with this name already exists" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to create department" });
  }
};

export const getDepartments = async (req: Request, res: Response): Promise<void> => {
  if (!isValidStatusFilter(req)) {
    res.status(400).json({ success: false, message: "Status must be ACTIVE or INACTIVE" });
    return;
  }
  const search = String(req.query.search || "").trim();
  const status = getStatusFilter(req);

  try {
    const departments = await prisma.department.findMany({
      where: {
        ...(status === undefined ? {} : { status }),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        head: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
    });
    res.json({ success: true, departments });
  } catch (error) {
    console.error("List departments failed:", error);
    res.status(500).json({ success: false, message: "Failed to load departments" });
  }
};

export const getDepartmentById = async (req: Request, res: Response): Promise<void> => {
  try {
    const department = await prisma.department.findUnique({
      where: { id: String(req.params.id) },
      include: {
        head: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
    });
    if (!department || (!isManagement(req) && !department.status)) {
      res.status(404).json({ success: false, message: "Department not found" });
      return;
    }
    res.json({ success: true, department });
  } catch (error) {
    console.error("Get department failed:", error);
    res.status(500).json({ success: false, message: "Failed to load department" });
  }
};

export const updateDepartment = async (req: Request, res: Response): Promise<void> => {
  const data = normalizeDepartmentInput(req, res);
  if (!data) return;
  if (!Object.keys(data).length) {
    res.status(400).json({ success: false, message: "Provide at least one department field to update" });
    return;
  }

  try {
    const id = String(req.params.id);
    const existing = await prisma.department.findUnique({ where: { id }, select: { id: true, headId: true } });
    if (!existing) {
      res.status(404).json({ success: false, message: "Department not found" });
      return;
    }
    if (data.headId !== undefined && data.headId !== existing.headId && !(await validateHead(data.headId))) {
      res.status(400).json({ success: false, message: "Department head must be an active employee or manager" });
      return;
    }
    if (data.name) {
      const duplicate = await prisma.department.findFirst({
        where: {
          name: { equals: data.name, mode: "insensitive" },
          id: { not: id },
        },
        select: { id: true },
      });
      if (duplicate) {
        res.status(409).json({ success: false, message: "A department with this name already exists" });
        return;
      }
    }

    const department = await prisma.department.update({
      where: { id },
      data,
      include: {
        head: { select: { id: true, name: true } },
        _count: { select: { users: true } },
      },
    });
    res.json({ success: true, message: "Department updated successfully", department });
  } catch (error) {
    console.error("Update department failed:", error);
    if (errorCode(error) === "P2002") {
      res.status(409).json({ success: false, message: "A department with this name already exists" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to update department" });
  }
};

export const deleteDepartment = async (req: Request, res: Response): Promise<void> => {
  try {
    const department = await prisma.department.update({
      where: { id: String(req.params.id) },
      data: { status: false },
    });
    res.json({ success: true, message: "Department deactivated successfully", department });
  } catch (error) {
    console.error("Deactivate department failed:", error);
    if (errorCode(error) === "P2025") {
      res.status(404).json({ success: false, message: "Department not found" });
      return;
    }
    res.status(500).json({ success: false, message: "Failed to deactivate department" });
  }
};

export const getDepartmentEmployees = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = String(req.params.id);
    const department = await prisma.department.findUnique({ where: { id }, select: { id: true } });
    if (!department) {
      res.status(404).json({ success: false, message: "Department not found" });
      return;
    }
    const employees = await prisma.user.findMany({
      where: { departmentId: id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
      orderBy: { name: "asc" },
    });
    res.json({ success: true, employees });
  } catch (error) {
    console.error("Get department employees failed:", error);
    res.status(500).json({ success: false, message: "Failed to load department employees" });
  }
};
