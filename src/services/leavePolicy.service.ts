import { AccrualType } from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";

type CreatePolicyInput = {
  name: string;
  description?: string;
  year: number;
};

type CreateRuleInput = {
  leaveTypeId: string;
  allocation: number;
  accrualType?: AccrualType;
  carryForward?: boolean;
  maxCarryForward?: number;
  encashmentAllowed?: boolean;
  allowNegativeBalance?: boolean;
};

export const createLeavePolicy = async (data: CreatePolicyInput) => {
  if (!data.name.trim() || !Number.isInteger(data.year) || data.year < 2000 || data.year > 9999) {
    throw new Error("A policy name and valid year are required");
  }
  const existing = await prisma.leavePolicy.findUnique({
    where: { name_year: { name: data.name.trim(), year: data.year } },
  });

  if (existing) {
    throw new Error("Leave policy with this name already exists for this year");
  }

  return prisma.leavePolicy.create({
    data: {
      name: data.name.trim(),
      description: data.description,
      year: data.year,
    },
  });
};

export const getLeavePolicies = async () => {
  return prisma.leavePolicy.findMany({
    include: {
      rules: {
        include: { leaveType: true },
      },
      assignments: {
        include: {
          employee: { select: { id: true, name: true, email: true } },
          department: { select: { id: true, name: true } },
          designation: { select: { id: true, name: true } },
        },
      },
      _count: {
        select: { rules: true, assignments: true },
      },
    },
    orderBy: [{ year: "desc" }, { name: "asc" }],
  });
};

export const getLeavePolicyById = async (id: string) => {
  return prisma.leavePolicy.findUnique({
    where: { id },
    include: {
      rules: {
        include: { leaveType: true },
      },
      assignments: {
        include: {
          employee: { select: { id: true, name: true, email: true } },
          department: true,
          designation: true,
        },
      },
    },
  });
};

export const updateLeavePolicy = async (
  id: string,
  data: Partial<CreatePolicyInput>
) => {
  const policy = await prisma.leavePolicy.findUnique({ where: { id } });

  if (!policy) {
    throw new Error("Leave policy not found");
  }

  const name = data.name?.trim() || policy.name;
  const year = data.year ?? policy.year;

  if (!name || !Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error("A policy name and valid year are required");
  }

  if (name !== policy.name || year !== policy.year) {
    const duplicate = await prisma.leavePolicy.findUnique({
      where: { name_year: { name, year } },
    });
    if (duplicate && duplicate.id !== id) {
      throw new Error("Leave policy with this name already exists for this year");
    }
  }

  return prisma.leavePolicy.update({
    where: { id },
    data: {
      name,
      description: data.description,
      year,
    },
  });
};

export const addPolicyRule = async (policyId: string, data: CreateRuleInput) => {
  if (!Number.isFinite(data.allocation) || data.allocation < 0) {
    throw new Error("Allocation must be a non-negative number");
  }
  if (
    data.maxCarryForward !== undefined &&
    (!Number.isFinite(data.maxCarryForward) || data.maxCarryForward < 0)
  ) {
    throw new Error("Maximum carry-forward must be a non-negative number");
  }
  const policy = await prisma.leavePolicy.findUnique({ where: { id: policyId } });

  if (!policy) {
    throw new Error("Leave policy not found");
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: data.leaveTypeId, isActive: true },
  });

  if (!leaveType) {
    throw new Error("Leave type not found or inactive");
  }

  return prisma.leavePolicyRule.upsert({
    where: { policyId_leaveTypeId: { policyId, leaveTypeId: data.leaveTypeId } },
    create: {
      policyId,
      leaveTypeId: data.leaveTypeId,
      allocation: data.allocation,
      accrualType: data.accrualType ?? AccrualType.YEARLY,
      carryForward: data.carryForward ?? false,
      maxCarryForward: data.maxCarryForward,
      encashmentAllowed: data.encashmentAllowed ?? false,
      allowNegativeBalance: data.allowNegativeBalance ?? false,
    },
    update: {
      allocation: data.allocation,
      accrualType: data.accrualType,
      carryForward: data.carryForward,
      maxCarryForward: data.maxCarryForward,
      encashmentAllowed: data.encashmentAllowed,
      allowNegativeBalance: data.allowNegativeBalance,
    },
  });
};

export const removePolicyRule = async (policyId: string, ruleId: string) => {
  const rule = await prisma.leavePolicyRule.findFirst({
    where: { id: ruleId, policyId },
  });

  if (!rule) {
    throw new Error("Policy rule not found");
  }

  return prisma.leavePolicyRule.delete({ where: { id: ruleId } });
};

export const activatePolicy = async (id: string) => {
  const policy = await prisma.leavePolicy.findUnique({ where: { id } });

  if (!policy) {
    throw new Error("Leave policy not found");
  }

  return prisma.leavePolicy.update({
    where: { id },
    data: { isActive: true },
  });
};

export const deactivatePolicy = async (id: string) => {
  const policy = await prisma.leavePolicy.findUnique({ where: { id } });

  if (!policy) {
    throw new Error("Leave policy not found");
  }

  return prisma.leavePolicy.update({
    where: { id },
    data: { isActive: false },
  });
};
