import prisma from "../config/prisma.js";

export const initializeBalances = async (policyId: string) => {
  const policy = await prisma.leavePolicy.findUnique({
    where: { id: policyId },
    include: {
      rules: true,
      assignments: true,
    },
  });

  if (!policy) {
    throw new Error("Leave policy not found");
  }

  const employeeIds = new Set<string>();

  for (const assignment of policy.assignments) {
    if (assignment.type === "EMPLOYEE" && assignment.employeeId) {
      const employee = await prisma.user.findFirst({
        where: {
          id: assignment.employeeId,
          status: true,
          role: { in: ["EMPLOYEE", "MANAGER"] },
        },
        select: { id: true },
      });
      if (employee) employeeIds.add(employee.id);
    } else if (assignment.type === "DEPARTMENT" && assignment.departmentId) {
      const deptEmployees = await prisma.user.findMany({
        where: {
          departmentId: assignment.departmentId,
          status: true,
          role: { in: ["EMPLOYEE", "MANAGER"] },
        },
        select: { id: true },
      });
      deptEmployees.forEach((e) => employeeIds.add(e.id));
    } else if (assignment.type === "DESIGNATION" && assignment.designationId) {
      const desigEmployees = await prisma.user.findMany({
        where: {
          designationId: assignment.designationId,
          status: true,
          role: { in: ["EMPLOYEE", "MANAGER"] },
        },
        select: { id: true },
      });
      desigEmployees.forEach((e) => employeeIds.add(e.id));
    } else if (assignment.type === "ALL_EMPLOYEES") {
      const allEmployees = await prisma.user.findMany({
        where: {
          status: true,
          role: { in: ["EMPLOYEE", "MANAGER"] },
        },
        select: { id: true },
      });
      allEmployees.forEach((e) => employeeIds.add(e.id));
    }
  }

  const balances = await prisma.$transaction(async (tx) => {
    const initialized = [];
    for (const employeeId of employeeIds) {
      for (const rule of policy.rules) {
        const allocation = Number(rule.allocation);
        const existing = await tx.employeeLeaveBalance.findUnique({
          where: {
            employeeId_leaveTypeId_year: {
              employeeId,
              leaveTypeId: rule.leaveTypeId,
              year: policy.year,
            },
          },
        });
        const used = Number(existing?.used ?? 0);
        const pending = Number(existing?.pending ?? 0);
        const remaining = Math.max(0, allocation - used - pending);
        const balance = await tx.employeeLeaveBalance.upsert({
          where: {
            employeeId_leaveTypeId_year: {
              employeeId,
              leaveTypeId: rule.leaveTypeId,
              year: policy.year,
            },
          },
          create: {
            employeeId,
            leaveTypeId: rule.leaveTypeId,
            year: policy.year,
            allocated: allocation,
            remaining: allocation,
          },
          update: { allocated: allocation, remaining },
        });
        initialized.push(balance);
      }
    }
    return initialized;
  });

  return {
    policyId,
    employeesProcessed: employeeIds.size,
    balancesCreated: balances.length,
  };
};

export const getEmployeeBalances = async (employeeId: string, year: number) => {
  return prisma.employeeLeaveBalance.findMany({
    where: { employeeId, year },
    include: {
      leaveType: {
        select: { id: true, name: true, code: true, category: true, isPaid: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });
};

export const getAllBalances = async (year: number) => {
  return prisma.employeeLeaveBalance.findMany({
    where: { year },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      leaveType: { select: { id: true, name: true, code: true } },
    },
    orderBy: [{ employeeId: "asc" }, { createdAt: "asc" }],
  });
};
