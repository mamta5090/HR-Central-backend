import prisma from "../config/prisma.js";

export const initializeEmployeeLeaveBalances = async (employee: {
  id: string;
  departmentId: string | null;
  designationId: string | null;
}): Promise<void> => {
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
