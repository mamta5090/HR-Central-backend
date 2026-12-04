import type { Prisma } from "../generated/prisma/client.js";
import { PolicyAssignmentType, Role } from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";

type AssignPolicyInput = {
  policyId: string;
  type: PolicyAssignmentType;
  employeeId?: string;
  departmentId?: string;
  designationId?: string;
};

export const assignPolicy = async (data: AssignPolicyInput) => {
  const policy = await prisma.leavePolicy.findUnique({
    where: { id: data.policyId },
  });

  if (!policy) {
    throw new Error("Leave policy not found");
  }
  if (!policy.isActive) {
    throw new Error("Cannot assign an inactive leave policy");
  }

  if (data.type === "EMPLOYEE" && data.employeeId) {
    const employee = await prisma.user.findFirst({
      where: {
        id: data.employeeId,
        status: true,
        role: { in: [Role.EMPLOYEE, Role.MANAGER] },
      },
      select: { id: true },
    });
    if (!employee) throw new Error("Active employee or manager not found");
    const existing = await prisma.leavePolicyAssignment.findFirst({
      where: {
        policyId: data.policyId,
        type: "EMPLOYEE",
        employeeId: data.employeeId,
      },
    });
    if (existing) {
      throw new Error("Policy already assigned to this employee");
    }
  }

  if (data.type === "DEPARTMENT" && data.departmentId) {
    const department = await prisma.department.findFirst({
      where: { id: data.departmentId, status: true },
      select: { id: true },
    });
    if (!department) throw new Error("Active department not found");
    const existing = await prisma.leavePolicyAssignment.findFirst({
      where: {
        policyId: data.policyId,
        type: "DEPARTMENT",
        departmentId: data.departmentId,
      },
    });
    if (existing) {
      throw new Error("Policy already assigned to this department");
    }
  }

  if (data.type === "DESIGNATION" && data.designationId) {
    const designation = await prisma.designation.findFirst({
      where: { id: data.designationId, status: true },
      select: { id: true },
    });
    if (!designation) throw new Error("Active designation not found");
    const existing = await prisma.leavePolicyAssignment.findFirst({
      where: {
        policyId: data.policyId,
        type: "DESIGNATION",
        designationId: data.designationId,
      },
    });
    if (existing) {
      throw new Error("Policy already assigned to this designation");
    }
  }

  if (data.type === "ALL_EMPLOYEES") {
    const existing = await prisma.leavePolicyAssignment.findFirst({
      where: {
        policyId: data.policyId,
        type: "ALL_EMPLOYEES",
      },
    });
    if (existing) {
      throw new Error("Policy already assigned to all employees");
    }
  }

  return prisma.leavePolicyAssignment.create({
    data: {
      policyId: data.policyId,
      type: data.type,
      employeeId: data.employeeId,
      departmentId: data.departmentId,
      designationId: data.designationId,
    },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      department: true,
      designation: true,
      policy: true,
    },
  });
};

export const getPolicyAssignments = async (policyId: string) => {
  return prisma.leavePolicyAssignment.findMany({
    where: { policyId },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      department: true,
      designation: true,
    },
    orderBy: { createdAt: "desc" },
  });
};

export const removeAssignment = async (assignmentId: string) => {
  const assignment = await prisma.leavePolicyAssignment.findUnique({
    where: { id: assignmentId },
  });

  if (!assignment) {
    throw new Error("Assignment not found");
  }

  return prisma.leavePolicyAssignment.delete({ where: { id: assignmentId } });
};

export const getEmployeesForAssignment = async (
  type: PolicyAssignmentType,
  employeeId?: string,
  departmentId?: string,
  designationId?: string
) => {
  const where: Prisma.UserWhereInput = {
    status: true,
    role: { in: [Role.EMPLOYEE, Role.MANAGER] },
  };

  if (type === "EMPLOYEE" && employeeId) {
    where.id = employeeId;
  } else if (type === "DEPARTMENT" && departmentId) {
    where.departmentId = departmentId;
  } else if (type === "DESIGNATION" && designationId) {
    where.designationId = designationId;
  }

  return prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      email: true,
      departmentId: true,
      designationId: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  });
};
