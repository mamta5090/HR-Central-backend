import prisma from "../config/prisma.js";

type CreateLeaveTypeInput = {
  name: string;
  code: string;
  description?: string;
  category?: string;
  isPaid?: boolean;
  allowHalfDay?: boolean;
  requiresApproval?: boolean;
  requiresDocument?: boolean;
  canEmployeeApply?: boolean;
};

export const createLeaveType = async (data: CreateLeaveTypeInput) => {
  const existing = await prisma.leaveType.findUnique({
    where: { code: data.code.toUpperCase() },
  });

  if (existing) {
    throw new Error("Leave type with this code already exists");
  }

  return prisma.leaveType.create({
    data: {
      name: data.name,
      code: data.code.toUpperCase(),
      description: data.description,
      category: (data.category as any) ?? "OTHER",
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

export const getActiveLeaveTypes = async () => {
  return prisma.leaveType.findMany({
    where: { isActive: true },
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
      name: data.name,
      code: data.code ? data.code.toUpperCase() : undefined,
      description: data.description,
      category: data.category as any,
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
