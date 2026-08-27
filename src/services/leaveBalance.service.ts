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
      employeeIds.add(assignment.employeeId);
    } else if (assignment.type === "DEPARTMENT" && assignment.departmentId) {
      const deptEmployees = await prisma.user.findMany({
        where: { departmentId: assignment.departmentId, status: true },
        select: { id: true },
      });
      deptEmployees.forEach((e) => employeeIds.add(e.id));
    } else if (assignment.type === "DESIGNATION" && assignment.designationId) {
      const desigEmployees = await prisma.user.findMany({
        where: { designationId: assignment.designationId, status: true },
        select: { id: true },
      });
      desigEmployees.forEach((e) => employeeIds.add(e.id));
    } else if (assignment.type === "ALL_EMPLOYEES") {
      const allEmployees = await prisma.user.findMany({
        where: { status: true, role: "EMPLOYEE" },
        select: { id: true },
      });
      allEmployees.forEach((e) => employeeIds.add(e.id));
    }
  }

  const created: any[] = [];

  for (const employeeId of employeeIds) {
    for (const rule of policy.rules) {
      const allocation = Number(rule.allocation);

      const existing = await prisma.employeeLeaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId,
            leaveTypeId: rule.leaveTypeId,
            year: policy.year,
          },
        },
      });

      if (existing) {
        const updated = await prisma.employeeLeaveBalance.update({
          where: { id: existing.id },
          data: {
            allocated: allocation,
            remaining: allocation - Number(existing.used) - Number(existing.pending),
          },
        });
        created.push(updated);
      } else {
        const balance = await prisma.employeeLeaveBalance.create({
          data: {
            employeeId,
            leaveTypeId: rule.leaveTypeId,
            year: policy.year,
            allocated: allocation,
            remaining: allocation,
          },
        });
        created.push(balance);
      }
    }
  }

  return {
    policyId,
    employeesProcessed: employeeIds.size,
    balancesCreated: created.length,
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
