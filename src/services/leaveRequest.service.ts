import prisma from "../config/prisma.js";
import { sendLeaveRequestEmail } from "./email.service.js";

type ApplyLeaveInput = {
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  fromSession?: string;
  toSession?: string;
  contactDetails?: string;
  reason: string;
  ccRecipients?: string[];
  documentUrl?: string;
};

export const applyLeave = async (employeeId: string, data: ApplyLeaveInput) => {
  const leaveType = await prisma.leaveType.findFirst({
    where: { id: data.leaveTypeId, isActive: true },
  });

  if (!leaveType) {
    throw new Error("Leave type not found or inactive");
  }

  if (!leaveType.canEmployeeApply) {
    throw new Error("Employees cannot apply for this leave type");
  }

  const fromDate = new Date(data.fromDate);
  const toDate = new Date(data.toDate);

  if (toDate < fromDate) {
    throw new Error("To date must be after from date");
  }

  const currentYear = fromDate.getFullYear();

  let totalDays = 0;
  const current = new Date(fromDate);
  while (current <= toDate) {
    const day = current.getDay();
    if (day !== 0 && day !== 6) {
      totalDays++;
    }
    current.setDate(current.getDate() + 1);
  }

  if (data.fromSession === "FIRST_HALF" || data.fromSession === "SECOND_HALF") {
    totalDays -= 0.5;
  }
  if (data.toSession === "FIRST_HALF" || data.toSession === "SECOND_HALF") {
    if (fromDate.getTime() !== toDate.getTime()) {
      totalDays -= 0.5;
    }
  }

  if (totalDays <= 0) {
    throw new Error("Leave must be at least half a day");
  }

  const balance = await prisma.employeeLeaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId,
        leaveTypeId: data.leaveTypeId,
        year: currentYear,
      },
    },
  });

  if (!balance) {
    throw new Error("No leave balance found for this leave type and year");
  }

  if (Number(balance.remaining) < totalDays) {
    throw new Error(
      `Insufficient leave balance. Available: ${balance.remaining}, Requested: ${totalDays}`
    );
  }

  const overlapping = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: { in: ["PENDING", "APPROVED"] },
      OR: [
        {
          fromDate: { lte: toDate },
          toDate: { gte: fromDate },
        },
      ],
    },
  });

  if (overlapping) {
    throw new Error("Leave request overlaps with an existing request");
  }

  const request = await prisma.leaveRequest.create({
    data: {
      employeeId,
      leaveTypeId: data.leaveTypeId,
      fromDate,
      toDate,
      fromSession: (data.fromSession as any) ?? "FULL_DAY",
      toSession: (data.toSession as any) ?? "FULL_DAY",
      totalDays,
      contactDetails: data.contactDetails,
      reason: data.reason,
      documentUrl: data.documentUrl,
    },
    include: {
      leaveType: { select: { name: true, code: true } },
    },
  });

  await prisma.employeeLeaveBalance.update({
    where: { id: balance.id },
    data: {
      pending: Number(balance.pending) + totalDays,
      remaining: Number(balance.remaining) - totalDays,
    },
  });

  // Send leave request notification email with CC recipients
  try {
    // Get admin/HR users to notify (recipients)
    const admins = await prisma.user.findMany({
      where: { role: { in: ["ADMIN", "HR"] }, status: true },
      select: { email: true },
    });

    const recipientEmails = admins.map((a) => a.email);

    if (recipientEmails.length > 0) {
      // Get employee details for the email
      const employee = await prisma.user.findUnique({
        where: { id: employeeId },
        select: { name: true, email: true },
      });

      if (employee) {
        const sessionLabel = (s?: string) =>
          s === "FIRST_HALF" ? "First Half" : s === "SECOND_HALF" ? "Second Half" : "Full Day";

        await sendLeaveRequestEmail({
          employeeName: employee.name,
          employeeEmail: employee.email,
          leaveType: request.leaveType.name,
          fromDate: request.fromDate.toISOString().split("T")[0],
          toDate: request.toDate.toISOString().split("T")[0],
          totalDays: Number(request.totalDays),
          reason: request.reason,
          contactDetails: request.contactDetails || undefined,
          documentUrl: request.documentUrl || undefined,
          fromSession: sessionLabel(request.fromSession),
          toSession: sessionLabel(request.toSession),
          recipientEmails,
          ccRecipients: data.ccRecipients,
        });
      }
    }
  } catch (emailError) {
    // Don't fail the leave request if email sending fails
    console.error("Failed to send leave request email:", emailError);
  }

  return request;
};

export const getMyLeaveRequests = async (employeeId: string) => {
  return prisma.leaveRequest.findMany({
    where: { employeeId },
    include: {
      leaveType: { select: { id: true, name: true, code: true, category: true } },
    },
    orderBy: { createdAt: "desc" },
  });
};

export const getAllLeaveRequests = async () => {
  return prisma.leaveRequest.findMany({
    include: {
      employee: { select: { id: true, name: true, email: true } },
      leaveType: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: "desc" },
  });
};

export const getLeaveRequestById = async (id: string) => {
  return prisma.leaveRequest.findUnique({
    where: { id },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      leaveType: { select: { id: true, name: true, code: true } },
    },
  });
};

export const approveLeave = async (requestId: string, approvedBy: string) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
  });

  if (!request) {
    throw new Error("Leave request not found");
  }

  if (request.status !== "PENDING") {
    throw new Error(`Cannot approve leave with status: ${request.status}`);
  }

  const currentYear = request.fromDate.getFullYear();

  const updatedRequest = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: {
      status: "APPROVED",
      approvedBy,
      approvedAt: new Date(),
    },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      leaveType: { select: { id: true, name: true, code: true } },
    },
  });

  const balance = await prisma.employeeLeaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        year: currentYear,
      },
    },
  });

  if (balance) {
    await prisma.employeeLeaveBalance.update({
      where: { id: balance.id },
      data: {
        used: Number(balance.used) + Number(request.totalDays),
        pending: Math.max(0, Number(balance.pending) - Number(request.totalDays)),
      },
    });
  }

  return updatedRequest;
};

export const rejectLeave = async (
  requestId: string,
  rejectionReason: string
) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
  });

  if (!request) {
    throw new Error("Leave request not found");
  }

  if (request.status !== "PENDING") {
    throw new Error(`Cannot reject leave with status: ${request.status}`);
  }

  const currentYear = request.fromDate.getFullYear();

  const updatedRequest = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: {
      status: "REJECTED",
      rejectionReason,
    },
    include: {
      employee: { select: { id: true, name: true, email: true } },
      leaveType: { select: { id: true, name: true, code: true } },
    },
  });

  const balance = await prisma.employeeLeaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        year: currentYear,
      },
    },
  });

  if (balance) {
    await prisma.employeeLeaveBalance.update({
      where: { id: balance.id },
      data: {
        pending: Math.max(0, Number(balance.pending) - Number(request.totalDays)),
        remaining: Number(balance.remaining) + Number(request.totalDays),
      },
    });
  }

  return updatedRequest;
};

export const cancelLeave = async (requestId: string, employeeId: string) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
  });

  if (!request) {
    throw new Error("Leave request not found");
  }

  if (request.employeeId !== employeeId) {
    throw new Error("You can only cancel your own leave requests");
  }

  if (request.status !== "PENDING") {
    throw new Error(`Cannot cancel leave with status: ${request.status}`);
  }

  const currentYear = request.fromDate.getFullYear();

  const updatedRequest = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: { status: "CANCELLED" },
    include: {
      leaveType: { select: { id: true, name: true, code: true } },
    },
  });

  const balance = await prisma.employeeLeaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        year: currentYear,
      },
    },
  });

  if (balance) {
    await prisma.employeeLeaveBalance.update({
      where: { id: balance.id },
      data: {
        pending: Math.max(0, Number(balance.pending) - Number(request.totalDays)),
        remaining: Number(balance.remaining) + Number(request.totalDays),
      },
    });
  }

  return updatedRequest;
};
