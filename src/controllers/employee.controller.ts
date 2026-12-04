import type { Request, Response } from "express";
import type { Prisma } from "../generated/prisma/client.js";
import { EmploymentStatus, Role } from "../generated/prisma/enums.js";
import path from "path";
import prisma from "../config/prisma.js";
import { deleteFileFromS3, uploadFileToS3 } from "../services/s3.service.js";
import { sendEmployeeLoginIdEmail } from "../services/email.service.js";
import { generateEmployeeLoginId } from "../utils/generateLoginId.js";

const employeeSelect = {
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
  employmentStatus: true,
  profilePictureUrl: true,
  resignationDate: true,
  exitDate: true,
  managerId: true,
  createdAt: true,
  updatedAt: true,
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, name: true } },
  manager: { select: { id: true, name: true, loginId: true } },
  documents: {
    select: {
      id: true,
      name: true,
      url: true,
      mimeType: true,
      size: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
};

const employmentTypes = new Set(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"]);
const employmentStatuses = new Set([
  "ACTIVE",
  "PROBATION",
  "RESIGNED",
  "TERMINATED",
  "INACTIVE",
]);
const managementRoles = new Set(["ADMIN", "HR"]);

const routeParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? value[0] || "" : value || "";

const isManagement = (req: Request): boolean =>
  managementRoles.has(String(req.user?.role).toUpperCase());

const validDate = (value: unknown): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" && !(value instanceof Date)) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const isLoginIdUniqueConflict = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; meta?: { target?: unknown } };
  const target = candidate.meta?.target;
  return candidate.code === "P2002" &&
    (target === "loginId" ||
      (typeof target === "string" && target.includes("loginId")) ||
      (Array.isArray(target) && target.includes("loginId")));
};

const employeeWhere = (req: Request): Prisma.UserWhereInput => {
  if (isManagement(req)) {
    return { role: { in: [Role.EMPLOYEE, Role.MANAGER] } };
  }
  if (req.user?.role === "MANAGER") {
    return {
      role: Role.EMPLOYEE,
      managerId: req.user.id,
    };
  }
  return { id: req.user!.id, role: Role.EMPLOYEE };
};

const canViewEmployee = async (req: Request, employeeId: string): Promise<boolean> => {
  if (isManagement(req)) return true;
  if (req.user?.role === "MANAGER") {
    const report = await prisma.user.findFirst({
      where: {
        id: employeeId,
        OR: [{ id: req.user.id }, { managerId: req.user.id, role: Role.EMPLOYEE }],
      },
      select: { id: true },
    });
    return Boolean(report);
  }
  return req.user?.id === employeeId;
};

const initializeLeaveBalances = async (
  employee: { id: string; departmentId: string | null; designationId: string | null }
): Promise<void> => {
  const year = new Date().getFullYear();
  const policies = await prisma.leavePolicy.findMany({
    where: { isActive: true, year },
    include: { rules: true, assignments: true },
  });

  for (const policy of policies) {
    const applies = policy.assignments.some((assignment) =>
      assignment.type === "ALL_EMPLOYEES" ||
      (assignment.type === "EMPLOYEE" && assignment.employeeId === employee.id) ||
      (assignment.type === "DEPARTMENT" && assignment.departmentId === employee.departmentId) ||
      (assignment.type === "DESIGNATION" && assignment.designationId === employee.designationId)
    );
    if (!applies) continue;

    for (const rule of policy.rules) {
      const allocation = Number(rule.allocation);
      await prisma.employeeLeaveBalance.upsert({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: employee.id,
            leaveTypeId: rule.leaveTypeId,
            year,
          },
        },
        create: {
          employeeId: employee.id,
          leaveTypeId: rule.leaveTypeId,
          year,
          allocated: allocation,
          remaining: allocation,
        },
        update: {},
      });
    }
  }
};

export const listEmployees = async (req: Request, res: Response): Promise<void> => {
  const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || "20"), 10) || 20));
  const search = String(req.query.search || "").trim();
  const status = String(req.query.status || "").toUpperCase();
  const departmentId = String(req.query.departmentId || "").trim();
  const employmentType = String(req.query.employmentType || "").toUpperCase();

  if (status && !employmentStatuses.has(status)) {
    res.status(400).json({ success: false, message: "Invalid employment status" });
    return;
  }
  if (employmentType && !employmentTypes.has(employmentType)) {
    res.status(400).json({ success: false, message: "Invalid employment type" });
    return;
  }

  try {
    const where: Prisma.UserWhereInput = {
      ...employeeWhere(req),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { email: { contains: search, mode: "insensitive" as const } },
              { loginId: { contains: search, mode: "insensitive" as const } },
              { phone: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(status ? { employmentStatus: status as EmploymentStatus } : {}),
      ...(employmentType ? { employmentType } : {}),
      ...(departmentId ? { departmentId } : {}),
    };
    const [employees, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: employeeSelect,
        orderBy: [{ createdAt: "desc" }, { name: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    res.json({
      success: true,
      employees,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error("List employees failed:", error);
    res.status(500).json({ success: false, message: "Failed to load employees" });
  }
};

export const getEmployee = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = routeParam(req.params.id);
    if (!(await canViewEmployee(req, employeeId))) {
      res.status(403).json({ success: false, message: "You cannot view this employee" });
      return;
    }
    const employee = await prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
      select: employeeSelect,
    });
    if (!employee) {
      res.status(404).json({ success: false, message: "Employee not found" });
      return;
    }
    res.json({ success: true, employee });
  } catch (error) {
    console.error("Get employee failed:", error);
    res.status(500).json({ success: false, message: "Failed to load employee" });
  }
};

export const getMyEmployeeProfile = async (req: Request, res: Response): Promise<void> => {
  try {
    const employee = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: employeeSelect,
    });
    if (!employee || !["EMPLOYEE", "MANAGER"].includes(employee.role)) {
      res.status(404).json({ success: false, message: "Employee profile not found" });
      return;
    }
    res.json({ success: true, employee });
  } catch (error) {
    console.error("Get own employee profile failed:", error);
    res.status(500).json({ success: false, message: "Failed to load employee profile" });
  }
};

export const createEmployee = async (req: Request, res: Response): Promise<void> => {
  const {
    name,
    email,
    phone,
    departmentId,
    designationId,
    joiningDate,
    location,
    employmentType = "FULL_TIME",
    employmentStatus = "ACTIVE",
    managerId,
    role = "EMPLOYEE",
  } = req.body as Record<string, unknown>;

  if (typeof name !== "string" || name.trim().length < 2 || name.trim().length > 100) {
    res.status(400).json({ success: false, message: "Name must be between 2 and 100 characters" });
    return;
  }
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ success: false, message: "A valid email is required" });
    return;
  }
  if (typeof employmentType !== "string" || !employmentTypes.has(employmentType)) {
    res.status(400).json({ success: false, message: "Invalid employment type" });
    return;
  }
  if (typeof employmentStatus !== "string" || !employmentStatuses.has(employmentStatus)) {
    res.status(400).json({ success: false, message: "Invalid employment status" });
    return;
  }
  if (role !== "EMPLOYEE" && role !== "MANAGER") {
    res.status(400).json({ success: false, message: "Employee role must be EMPLOYEE or MANAGER" });
    return;
  }
  const parsedJoiningDate = validDate(joiningDate);
  if (joiningDate !== undefined && parsedJoiningDate === undefined) {
    res.status(400).json({ success: false, message: "Invalid joining date" });
    return;
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
    if (existing) {
      res.status(409).json({ success: false, message: "Email already exists" });
      return;
    }
    if (departmentId && !(await prisma.department.findFirst({
      where: { id: String(departmentId), status: true },
      select: { id: true },
    }))) {
      res.status(400).json({ success: false, message: "Active department not found" });
      return;
    }
    if (designationId) {
      const designation = await prisma.designation.findUnique({
        where: { id: String(designationId) },
        select: { id: true, departmentId: true, status: true },
      });
      if (!designation || !designation.status) {
        res.status(400).json({ success: false, message: "Active designation not found" });
        return;
      }
      const selectedDepartmentId = departmentId ? String(departmentId) : null;
      if (designation.departmentId && designation.departmentId !== selectedDepartmentId) {
        res.status(400).json({ success: false, message: "Designation does not belong to the selected department" });
        return;
      }
    }
    if (managerId) {
      const manager = await prisma.user.findFirst({
        where: { id: String(managerId), role: "MANAGER", status: true },
        select: { id: true },
      });
      if (!manager) {
        res.status(400).json({ success: false, message: "Reporting manager not found or inactive" });
        return;
      }
    }

    let employee: Prisma.UserGetPayload<{ select: typeof employeeSelect }> | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        employee = await prisma.user.create({
          data: {
            name: name.trim(),
            email: normalizedEmail,
            loginId: await generateEmployeeLoginId(),
            password: "",
            role: role as typeof Role.EMPLOYEE | typeof Role.MANAGER,
            phone: typeof phone === "string" ? phone.trim() || null : null,
            departmentId: departmentId ? String(departmentId) : null,
            designationId: designationId ? String(designationId) : null,
            joiningDate: parsedJoiningDate || null,
            location: typeof location === "string" ? location.trim() || null : null,
            employmentType,
            employmentStatus: employmentStatus as EmploymentStatus,
            managerId: managerId ? String(managerId) : null,
            passwordSet: false,
            profileCompleted: false,
            status: true,
          },
          select: employeeSelect,
        });
        break;
      } catch (error) {
        if (!isLoginIdUniqueConflict(error) || attempt === 4) throw error;
      }
    }

    if (!employee) throw new Error("Could not generate a unique employee ID");

    let emailSent = true;
    try {
      await sendEmployeeLoginIdEmail({
        name: employee.name,
        email: employee.email,
        loginId: employee.loginId,
      });
    } catch (error) {
      emailSent = false;
      console.error("Employee created but login ID email failed:", error);
    }

    let leaveBalancesInitialized = true;
    try {
      await initializeLeaveBalances(employee);
    } catch (error) {
      leaveBalancesInitialized = false;
      console.error("Employee created but leave balance initialization failed:", error);
    }

    res.status(201).json({
      success: true,
      message: [
        emailSent
          ? "Employee created and login ID sent successfully"
          : "Employee created but login ID email could not be sent",
        !leaveBalancesInitialized ? "Leave balances could not be initialized" : "",
      ].filter(Boolean).join(". "),
      employee,
      emailSent,
      leaveBalancesInitialized,
    });
  } catch (error) {
    console.error("Create employee failed:", error);
    res.status(500).json({ success: false, message: "Failed to create employee" });
  }
};

export const updateEmployee = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as Record<string, unknown>;
  const data: Record<string, unknown> = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      res.status(400).json({ success: false, message: "Name must be between 2 and 100 characters" });
      return;
    }
    data.name = body.name.trim();
  }
  if (body.email !== undefined) {
    if (typeof body.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
      res.status(400).json({ success: false, message: "A valid email is required" });
      return;
    }
    data.email = body.email.trim().toLowerCase();
  }
  for (const field of ["phone", "location"] as const) {
    if (body[field] !== undefined) {
      if (body[field] !== null && typeof body[field] !== "string") {
        res.status(400).json({ success: false, message: `Invalid ${field}` });
        return;
      }
      data[field] = typeof body[field] === "string" ? body[field].trim() || null : null;
    }
  }
  for (const field of ["departmentId", "designationId", "managerId"] as const) {
    if (body[field] !== undefined) data[field] = body[field] ? String(body[field]) : null;
  }
  if (body.joiningDate !== undefined) {
    const date = validDate(body.joiningDate);
    if (date === undefined) {
      res.status(400).json({ success: false, message: "Invalid joining date" });
      return;
    }
    data.joiningDate = date;
  }
  if (body.resignationDate !== undefined || body.exitDate !== undefined) {
    for (const field of ["resignationDate", "exitDate"] as const) {
      if (body[field] !== undefined) {
        const date = validDate(body[field]);
        if (date === undefined) {
          res.status(400).json({ success: false, message: `Invalid ${field}` });
          return;
        }
        data[field] = date;
      }
    }
  }
  if (body.employmentType !== undefined) {
    if (typeof body.employmentType !== "string" || !employmentTypes.has(body.employmentType)) {
      res.status(400).json({ success: false, message: "Invalid employment type" });
      return;
    }
    data.employmentType = body.employmentType;
  }
  if (body.employmentStatus !== undefined) {
    if (typeof body.employmentStatus !== "string" || !employmentStatuses.has(body.employmentStatus)) {
      res.status(400).json({ success: false, message: "Invalid employment status" });
      return;
    }
    data.employmentStatus = body.employmentStatus;
  }
  if (body.status !== undefined) {
    if (typeof body.status !== "boolean") {
      res.status(400).json({ success: false, message: "Account status must be a boolean" });
      return;
    }
    data.status = body.status;
  }
  if (body.role !== undefined) {
    if (body.role !== "EMPLOYEE" && body.role !== "MANAGER") {
      res.status(400).json({ success: false, message: "Employee role must be EMPLOYEE or MANAGER" });
      return;
    }
    data.role = body.role;
  }

  try {
    const employeeId = routeParam(req.params.id);
    const current = await prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
      select: { id: true, role: true, departmentId: true, designationId: true },
    });
    if (!current) {
      res.status(404).json({ success: false, message: "Employee not found" });
      return;
    }
    if (data.email) {
      const duplicate = await prisma.user.findFirst({
        where: { email: String(data.email), id: { not: current.id } },
        select: { id: true },
      });
      if (duplicate) {
        res.status(409).json({ success: false, message: "Email already exists" });
        return;
      }
    }
    const effectiveDepartmentId = data.departmentId === undefined
      ? current.departmentId
      : data.departmentId === null ? null : String(data.departmentId);
    const effectiveDesignationId = data.designationId === undefined
      ? current.designationId
      : data.designationId === null ? null : String(data.designationId);

    if (
      data.departmentId !== undefined &&
      effectiveDepartmentId !== current.departmentId &&
      effectiveDepartmentId &&
      !(await prisma.department.findFirst({
        where: { id: effectiveDepartmentId, status: true },
        select: { id: true },
      }))
    ) {
      res.status(400).json({ success: false, message: "Active department not found" });
      return;
    }
    if (effectiveDesignationId) {
      const designation = await prisma.designation.findUnique({
        where: { id: effectiveDesignationId },
        select: { id: true, departmentId: true, status: true },
      });
      if (!designation) {
        res.status(400).json({ success: false, message: "Designation not found" });
        return;
      }
      const designationChanged = effectiveDesignationId !== current.designationId;
      if (designationChanged && !designation.status) {
        res.status(400).json({ success: false, message: "Active designation not found" });
        return;
      }
      if (designation.departmentId && designation.departmentId !== effectiveDepartmentId) {
        res.status(400).json({ success: false, message: "Designation does not belong to the selected department" });
        return;
      }
      if (designationChanged && designation.departmentId && !(await prisma.department.findFirst({
        where: { id: designation.departmentId, status: true },
        select: { id: true },
      }))) {
        res.status(400).json({ success: false, message: "Designation belongs to an inactive department" });
        return;
      }
      if (
        data.departmentId !== undefined &&
        effectiveDepartmentId !== current.departmentId &&
        designation.departmentId &&
        !(await prisma.department.findFirst({
          where: { id: designation.departmentId, status: true },
          select: { id: true },
        }))
      ) {
        res.status(400).json({ success: false, message: "Designation belongs to an inactive department" });
        return;
      }
    }
    if (data.managerId) {
      if (data.managerId === current.id || !(await prisma.user.findFirst({
        where: { id: String(data.managerId), role: "MANAGER", status: true },
        select: { id: true },
      }))) {
        res.status(400).json({ success: false, message: "Reporting manager not found or invalid" });
        return;
      }
    }
    const employee = await prisma.user.update({
      where: { id: current.id },
      data,
      select: employeeSelect,
    });
    res.json({ success: true, employee });
  } catch (error) {
    console.error("Update employee failed:", error);
    res.status(500).json({ success: false, message: "Failed to update employee" });
  }
};

export const updateMyEmployeeProfile = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as Record<string, unknown>;
  const data: { name?: string; phone?: string | null; location?: string | null; profileCompleted?: boolean } = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
      res.status(400).json({ success: false, message: "Name must be between 2 and 100 characters" });
      return;
    }
    data.name = body.name.trim();
  }
  for (const field of ["phone", "location"] as const) {
    if (body[field] !== undefined) {
      if (body[field] !== null && typeof body[field] !== "string") {
        res.status(400).json({ success: false, message: `Invalid ${field}` });
        return;
      }
      data[field] = typeof body[field] === "string" ? body[field].trim() || null : null;
    }
  }
  if (!Object.keys(data).length) {
    res.status(400).json({ success: false, message: "No permitted profile fields were provided" });
    return;
  }
  try {
    const employee = await prisma.user.update({
      where: { id: req.user!.id },
      data: { ...data, profileCompleted: true },
      select: employeeSelect,
    });
    res.json({ success: true, employee });
  } catch (error) {
    console.error("Update own employee profile failed:", error);
    res.status(500).json({ success: false, message: "Failed to update employee profile" });
  }
};

export const deleteEmployee = async (req: Request, res: Response): Promise<void> => {
  try {
    const employeeId = routeParam(req.params.id);
    const employee = await prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
      select: { id: true },
    });
    if (!employee) {
      res.status(404).json({ success: false, message: "Employee not found" });
      return;
    }
    await prisma.user.update({
      where: { id: employee.id },
      data: { status: false, employmentStatus: "INACTIVE", managerId: null },
    });
    res.json({ success: true, message: "Employee deactivated successfully" });
  } catch (error) {
    console.error("Deactivate employee failed:", error);
    res.status(500).json({ success: false, message: "Failed to deactivate employee" });
  }
};

export const uploadEmployeeProfilePicture = async (req: Request, res: Response): Promise<void> => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ success: false, message: "Profile picture file is required" });
    return;
  }
  if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
    res.status(400).json({ success: false, message: "Profile pictures must be PNG or JPEG" });
    return;
  }
  try {
    const employeeId = routeParam(req.params.id);
    if (
      !(await canViewEmployee(req, employeeId)) ||
      (!isManagement(req) && req.user?.id !== employeeId)
    ) {
      res.status(403).json({ success: false, message: "You cannot update this employee profile" });
      return;
    }
    const previous = await prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
      select: { id: true, profilePictureKey: true },
    });
    if (!previous) {
      res.status(404).json({ success: false, message: "Employee not found" });
      return;
    }
    const uploaded = await uploadFileToS3(file, "employee-profiles");
    const employee = await prisma.user.update({
      where: { id: previous.id },
      data: { profilePictureUrl: uploaded.url, profilePictureKey: uploaded.key },
      select: employeeSelect,
    });
    if (previous.profilePictureKey) {
      try {
        await deleteFileFromS3(previous.profilePictureKey);
      } catch (error) {
        console.error("Could not remove replaced employee profile picture:", error);
      }
    }
    res.json({ success: true, employee });
  } catch (error) {
    console.error("Upload employee profile picture failed:", error);
    res.status(500).json({ success: false, message: "Failed to upload profile picture" });
  }
};

export const uploadEmployeeDocument = async (req: Request, res: Response): Promise<void> => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ success: false, message: "Document file is required" });
    return;
  }
  try {
    const employeeId = routeParam(req.params.id);
    if (
      !(await canViewEmployee(req, employeeId)) ||
      (!isManagement(req) && req.user?.id !== employeeId)
    ) {
      res.status(403).json({ success: false, message: "You cannot update this employee's documents" });
      return;
    }
    const employee = await prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
      select: { id: true },
    });
    if (!employee) {
      res.status(404).json({ success: false, message: "Employee not found" });
      return;
    }
    const stored = await uploadFileToS3(file, `employee-documents/${employee.id}`);
    const document = await prisma.employeeDocument.create({
      data: {
        employeeId: employee.id,
        name: path.basename(file.originalname),
        url: stored.url,
        key: stored.key,
        mimeType: file.mimetype,
        size: file.size,
      },
    });
    res.status(201).json({ success: true, document });
  } catch (error) {
    console.error("Upload employee document failed:", error);
    res.status(500).json({ success: false, message: "Failed to upload employee document" });
  }
};

export const deleteEmployeeDocument = async (req: Request, res: Response): Promise<void> => {
  try {
    const document = await prisma.employeeDocument.findUnique({
      where: { id: routeParam(req.params.documentId) },
      select: { id: true, key: true, employeeId: true },
    });
    if (!document) {
      res.status(404).json({ success: false, message: "Employee document not found" });
      return;
    }
    if (
      !(await canViewEmployee(req, document.employeeId)) ||
      (!isManagement(req) && req.user?.id !== document.employeeId)
    ) {
      res.status(403).json({ success: false, message: "You cannot delete this employee document" });
      return;
    }
    await prisma.employeeDocument.delete({ where: { id: document.id } });
    try {
      await deleteFileFromS3(document.key);
    } catch (error) {
      console.error("Document metadata deleted but stored file cleanup failed:", error);
      res.status(500).json({ success: false, message: "Document was removed, but its stored file could not be deleted" });
      return;
    }
    res.json({ success: true, message: "Employee document deleted successfully" });
  } catch (error) {
    console.error("Delete employee document failed:", error);
    res.status(500).json({ success: false, message: "Failed to delete employee document" });
  }
};
