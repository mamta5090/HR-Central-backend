import prisma from "../config/prisma.js";

type CreatePolicyInput = {
  name: string;
  description?: string;
  year: number;
};

type CreateRuleInput = {
  leaveTypeId: string;
  allocation: number;
  accrualType?: string;
  carryForward?: boolean;
  maxCarryForward?: number;
  encashmentAllowed?: boolean;
  allowNegativeBalance?: boolean;
};

export const createLeavePolicy = async (data: CreatePolicyInput) => {
  const existing = await prisma.leavePolicy.findUnique({
    where: { name_year: { name: data.name, year: data.year } },
  });

  if (existing) {
    throw new Error("Leave policy with this name already exists for this year");
  }

  return prisma.leavePolicy.create({
    data: {
      name: data.name,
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
      assignments: true,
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

  if (data.name && data.year) {
    const duplicate = await prisma.leavePolicy.findUnique({
      where: { name_year: { name: data.name, year: data.year } },
    });
    if (duplicate && duplicate.id !== id) {
      throw new Error("Leave policy with this name already exists for this year");
    }
  }

  return prisma.leavePolicy.update({
    where: { id },
    data: {
      name: data.name,
      description: data.description,
      year: data.year,
    },
  });
};

export const addPolicyRule = async (policyId: string, data: CreateRuleInput) => {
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
      accrualType: (data.accrualType as any) ?? "YEARLY",
      carryForward: data.carryForward ?? false,
      maxCarryForward: data.maxCarryForward,
      encashmentAllowed: data.encashmentAllowed ?? false,
      allowNegativeBalance: data.allowNegativeBalance ?? false,
    },
    update: {
      allocation: data.allocation,
      accrualType: data.accrualType as any,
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
