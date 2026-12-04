import { LeaveCategory } from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";

type CreateLeaveTypeInput = {
  name: string;
  code: string;
  description?: string;
  category?: LeaveCategory;
  isPaid?: boolean;
  allowHalfDay?: boolean;
  requiresApproval?: boolean;
  requiresDocument?: boolean;
  canEmployeeApply?: boolean;
};

export const createLeaveType = async (data: CreateLeaveTypeInput) => {
  const name = data.name.trim();
  const code = data.code.trim().toUpperCase();
  if (!name || !/^[A-Z0-9_-]+$/.test(code)) {
    throw new Error("A leave type name and valid code are required");
  }
  const existing = await prisma.leaveType.findUnique({
    where: { code },
  });

  if (existing) {
    throw new Error("Leave type with this code already exists");
  }

  return prisma.leaveType.create({
    data: {
      name,
      code,
      description: data.description,
      category: data.category ?? LeaveCategory.OTHER,
      isPaid: data.isPaid ?? true,
      allowHalfDay: data.allowHalfDay ?? true,
      requiresApproval: data.requiresApproval ?? true,
      requiresDocument: data.requiresDocument ?? false,
      canEmployeeApply: data.canEmployeeApply ?? true,
    },
  });
};

export const getLeaveTypes = async () => {
  return prisma.leaveType.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: { policyRules: true, balances: true, leaveRequests: true },
      },
    },
  });
};

export const getActiveLeaveTypes = async (applicableOnly = false) => {
  return prisma.leaveType.findMany({
    where: {
      isActive: true,
      ...(applicableOnly ? { canEmployeeApply: true } : {}),
    },
    orderBy: { name: "asc" },
  });
};

export const getLeaveTypeById = async (id: string) => {
  return prisma.leaveType.findUnique({
    where: { id },
    include: {
      policyRules: {
        include: { policy: true },
      },
      _count: {
        select: { balances: true, leaveRequests: true },
      },
    },
  });
};

export const updateLeaveType = async (
  id: string,
  data: Partial<CreateLeaveTypeInput>
) => {
  if (data.name !== undefined && !data.name.trim()) {
    throw new Error("Leave type name is required");
  }
  if (
    data.code !== undefined &&
    !/^[A-Z0-9_-]+$/.test(data.code.trim().toUpperCase())
  ) {
    throw new Error("Leave type code is invalid");
  }
  const leaveType = await prisma.leaveType.findUnique({ where: { id } });

  if (!leaveType) {
    throw new Error("Leave type not found");
  }

  if (data.code && data.code.toUpperCase() !== leaveType.code) {
    const duplicate = await prisma.leaveType.findUnique({
      where: { code: data.code.toUpperCase() },
    });
    if (duplicate) {
      throw new Error("Leave type with this code already exists");
    }
  }

  return prisma.leaveType.update({
    where: { id },
    data: {
      name: data.name?.trim(),
      code: data.code ? data.code.toUpperCase() : undefined,
      description: data.description,
      category: data.category,
      isPaid: data.isPaid,
      allowHalfDay: data.allowHalfDay,
      requiresApproval: data.requiresApproval,
      requiresDocument: data.requiresDocument,
      canEmployeeApply: data.canEmployeeApply,
    },
  });
};

export const deactivateLeaveType = async (id: string) => {
  const leaveType = await prisma.leaveType.findUnique({ where: { id } });

  if (!leaveType) {
    throw new Error("Leave type not found");
  }

  return prisma.leaveType.update({
    where: { id },
    data: { isActive: false },
  });
};

export const activateLeaveType = async (id: string) => {
  const leaveType = await prisma.leaveType.findUnique({ where: { id } });

  if (!leaveType) {
    throw new Error("Leave type not found");
  }

  return prisma.leaveType.update({
    where: { id },
    data: { isActive: true },
  });
};
