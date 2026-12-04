import type { Prisma } from "../generated/prisma/client.js";
import {
  LeaveApprovalAction,
  LeaveRequestStatus,
  Role,
} from "../generated/prisma/enums.js";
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

type LeaveActor = {
  id: string;
  role: Role;
};

type LeaveRequestFilters = {
  employeeId?: string;
  departmentId?: string;
  leaveTypeId?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
};

type LeaveDateRange = {
  fromDate: Date;
  toDate: Date;
  fromSession: string;
  toSession: string;
};

const leaveRequestInclude = {
  employee: {
    select: {
      id: true,
      name: true,
      email: true,
      departmentId: true,
      managerId: true,
      department: { select: { id: true, name: true } },
    },
  },
  leaveType: {
    select: { id: true, name: true, code: true, category: true, isPaid: true },
  },
  approvalHistory: {
    include: { actor: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.LeaveRequestInclude;

export class LeaveRequestError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message);
  }
}

const parseDate = (value: string): Date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new LeaveRequestError("Dates must use YYYY-MM-DD format.", 400);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new LeaveRequestError("An invalid leave date was provided.", 400);
  }
  return parsed;
};

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

const nextDate = (date: Date) => new Date(date.getTime() + 24 * 60 * 60 * 1000);

const isHalfDay = (session: string) =>
  session === "FIRST_HALF" || session === "SECOND_HALF";

const calculateDaysByYear = (
  range: LeaveDateRange,
  rangeStart = range.fromDate,
  rangeEnd = range.toDate
) => {
  const start = rangeStart > range.fromDate ? rangeStart : range.fromDate;
  const end = rangeEnd < range.toDate ? rangeEnd : range.toDate;
  const daysByYear = new Map<number, number>();

  for (let day = new Date(start); day <= end; day = nextDate(day)) {
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;

    let amount = 1;
    if (dateKey(day) === dateKey(range.fromDate) && isHalfDay(range.fromSession)) {
      amount -= 0.5;
    }
    if (dateKey(day) === dateKey(range.toDate) && isHalfDay(range.toSession)) {
      amount -= 0.5;
    }
    if (amount > 0) {
      const year = day.getUTCFullYear();
      daysByYear.set(year, (daysByYear.get(year) ?? 0) + amount);
    }
  }

  return daysByYear;
};

const requestDateRange = (request: LeaveDateRange): LeaveDateRange => ({
  ...request,
  fromDate: parseDate(dateKey(request.fromDate)),
  toDate: parseDate(dateKey(request.toDate)),
});

const requestWhereForActor = (
  actor: LeaveActor,
  filters: LeaveRequestFilters
): Prisma.LeaveRequestWhereInput => {
  const where: Prisma.LeaveRequestWhereInput = {};

  if (actor.role === Role.EMPLOYEE) {
    where.employeeId = actor.id;
  } else if (actor.role === Role.MANAGER) {
    where.employee = { is: { managerId: actor.id } };
  }

  if (filters.employeeId) where.employeeId = filters.employeeId;
  if (filters.leaveTypeId) where.leaveTypeId = filters.leaveTypeId;
  if (filters.status) {
    if (!Object.values(LeaveRequestStatus).includes(filters.status as LeaveRequestStatus)) {
      throw new LeaveRequestError("Invalid leave request status.", 400);
    }
    where.status = filters.status as LeaveRequestStatus;
  }
  if (filters.departmentId) {
    where.employee = {
      is: {
        ...(actor.role === Role.MANAGER ? { managerId: actor.id } : {}),
        departmentId: filters.departmentId,
      },
    };
  }
  if (filters.fromDate || filters.toDate) {
    const from = filters.fromDate ? parseDate(filters.fromDate) : undefined;
    const to = filters.toDate ? parseDate(filters.toDate) : undefined;
    if (from && to && from > to) {
      throw new LeaveRequestError("The start date must be on or before the end date.", 400);
    }
    if (from || to) {
      where.fromDate = to ? { lte: to } : undefined;
      where.toDate = from ? { gte: from } : undefined;
    }
  }
  const search = filters.search?.trim();
  if (search) {
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : []),
      {
        OR: [
          { employee: { name: { contains: search, mode: "insensitive" } } },
          { employee: { email: { contains: search, mode: "insensitive" } } },
          { leaveType: { name: { contains: search, mode: "insensitive" } } },
          { leaveType: { code: { contains: search, mode: "insensitive" } } },
          { reason: { contains: search, mode: "insensitive" } },
        ],
      },
    ];
  }
  return where;
};

const updateBalancesForRequest = async (
  tx: Prisma.TransactionClient,
  request: LeaveDateRange & { employeeId: string; leaveTypeId: string; leaveType: { isPaid: boolean } },
  transition: "reserve" | "approve" | "release"
) => {
  const yearlyDays = calculateDaysByYear(requestDateRange(request));

  for (const [year, days] of yearlyDays) {
    const balance = await tx.employeeLeaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
        },
      },
    });

    if (!balance) {
      if (request.leaveType.isPaid) {
        throw new LeaveRequestError(
          `No leave balance is configured for ${year}. Contact HR before applying.`,
          400
        );
      }
      continue;
    }

    const allocated = Number(balance.allocated);
    const used = Number(balance.used);
    const pending = Number(balance.pending);
    let nextUsed = used;
    let nextPending = pending;

    if (transition === "reserve") {
      if (request.leaveType.isPaid && Number(balance.remaining) < days) {
        throw new LeaveRequestError(
          `Insufficient leave balance for ${year}. Available: ${balance.remaining}, requested: ${days}.`,
          400
        );
      }
      nextPending += days;
    } else if (transition === "approve") {
      if (pending < days) {
        throw new LeaveRequestError("The reserved leave balance is inconsistent.", 409);
      }
      nextPending -= days;
      nextUsed += days;
    } else {
      if (pending < days) {
        throw new LeaveRequestError("The reserved leave balance is inconsistent.", 409);
      }
      nextPending -= days;
    }

    await tx.employeeLeaveBalance.update({
      where: { id: balance.id },
      data: {
        used: nextUsed,
        pending: nextPending,
        remaining: Math.max(0, allocated - nextUsed - nextPending),
      },
    });
  }
};

export const applyLeave = async (employeeId: string, data: ApplyLeaveInput) => {
  const fromDate = parseDate(data.fromDate);
  const toDate = parseDate(data.toDate);
  if (toDate < fromDate) {
    throw new LeaveRequestError("The end date must be on or after the start date.", 400);
  }
  const fromSession = data.fromSession ?? "FULL_DAY";
  const toSession = data.toSession ?? "FULL_DAY";
  const validSessions = ["FULL_DAY", "FIRST_HALF", "SECOND_HALF"];
  if (!validSessions.includes(fromSession) || !validSessions.includes(toSession)) {
    throw new LeaveRequestError("Invalid leave session.", 400);
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: data.leaveTypeId, isActive: true, canEmployeeApply: true },
  });
  if (!leaveType) {
    throw new LeaveRequestError("Leave type not found or unavailable for applications.", 400);
  }
  if (!leaveType.allowHalfDay && (isHalfDay(fromSession) || isHalfDay(toSession))) {
    throw new LeaveRequestError("This leave type does not allow half-day applications.", 400);
  }
  if (leaveType.requiresDocument && !data.documentUrl) {
    throw new LeaveRequestError("A supporting document is required for this leave type.", 400);
  }
  if (data.documentUrl) {
    try {
      const documentUrl = new URL(data.documentUrl);
      if (documentUrl.protocol !== "https:" && documentUrl.protocol !== "http:") {
        throw new Error("Unsupported document URL scheme");
      }
    } catch {
      throw new LeaveRequestError("The supporting document URL is invalid.", 400);
    }
  }

  const range = { fromDate, toDate, fromSession, toSession };
  const daysByYear = calculateDaysByYear(range);
  const totalDays = [...daysByYear.values()].reduce((sum, days) => sum + days, 0);
  if (totalDays <= 0) {
    throw new LeaveRequestError("Leave must include at least half a working day.", 400);
  }

  const request = await prisma.$transaction(
    async (tx) => {
      const overlapping = await tx.leaveRequest.findFirst({
        where: {
          employeeId,
          status: { in: [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED] },
          fromDate: { lte: toDate },
          toDate: { gte: fromDate },
        },
        select: { id: true },
      });
      if (overlapping) {
        throw new LeaveRequestError("This application overlaps another pending or approved leave request.", 409);
      }

      const created = await tx.leaveRequest.create({
        data: {
          employeeId,
          leaveTypeId: data.leaveTypeId,
          fromDate,
          toDate,
          fromSession: fromSession as "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF",
          toSession: toSession as "FULL_DAY" | "FIRST_HALF" | "SECOND_HALF",
          totalDays,
          contactDetails: data.contactDetails?.trim() || null,
          reason: data.reason.trim(),
          documentUrl: data.documentUrl ?? null,
          status: leaveType.requiresApproval
            ? LeaveRequestStatus.PENDING
            : LeaveRequestStatus.APPROVED,
          approvedAt: leaveType.requiresApproval ? null : new Date(),
          approvalRemarks: leaveType.requiresApproval
            ? null
            : "Automatically approved because this leave type does not require approval.",
        },
      });

      await updateBalancesForRequest(
        tx,
        { ...range, employeeId, leaveTypeId: data.leaveTypeId, leaveType },
        "reserve"
      );
      if (!leaveType.requiresApproval) {
        await updateBalancesForRequest(
          tx,
          { ...range, employeeId, leaveTypeId: data.leaveTypeId, leaveType },
          "approve"
        );
      }
      await tx.leaveApprovalHistory.create({
        data: {
          leaveRequestId: created.id,
          actorId: employeeId,
          action: LeaveApprovalAction.SUBMITTED,
        },
      });
      if (!leaveType.requiresApproval) {
        await tx.leaveApprovalHistory.create({
          data: {
            leaveRequestId: created.id,
            action: LeaveApprovalAction.APPROVED,
            remarks: "Automatically approved because this leave type does not require approval.",
          },
        });
      }

      return tx.leaveRequest.findUniqueOrThrow({
        where: { id: created.id },
        include: leaveRequestInclude,
      });
    },
    { isolationLevel: "Serializable" }
  );

  try {
    const admins = await prisma.user.findMany({
      where: { role: { in: [Role.ADMIN, Role.HR] }, status: true },
      select: { email: true },
    });
    const employee = await prisma.user.findUnique({
      where: { id: employeeId },
      select: {
        name: true,
        email: true,
        manager: { select: { email: true } },
      },
    });
    const recipientEmails = [
      ...new Set([
        ...admins.map((admin) => admin.email),
        ...(employee?.manager?.email ? [employee.manager.email] : []),
      ]),
    ];
    if (employee && recipientEmails.length) {
      await sendLeaveRequestEmail({
        employeeName: employee.name,
        employeeEmail: employee.email,
        leaveType: leaveType.name,
        fromDate: data.fromDate,
        toDate: data.toDate,
        totalDays,
        reason: data.reason,
        contactDetails: data.contactDetails,
        documentUrl: data.documentUrl,
        fromSession,
        toSession,
        recipientEmails,
        ccRecipients: data.ccRecipients,
      });
    }
  } catch (error) {
    console.error("Failed to send leave request notification:", error);
  }

  return request;
};

export const getMyLeaveRequests = async (employeeId: string) =>
  prisma.leaveRequest.findMany({
    where: { employeeId },
    include: leaveRequestInclude,
    orderBy: { createdAt: "desc" },
  });

export const getLeaveRequests = async (
  actor: LeaveActor,
  filters: LeaveRequestFilters = {}
) =>
  prisma.leaveRequest.findMany({
    where: requestWhereForActor(actor, filters),
    include: leaveRequestInclude,
    orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }],
  });

export const getLeaveRequestById = async (id: string, actor: LeaveActor) => {
  const request = await prisma.leaveRequest.findUnique({
    where: { id },
    include: leaveRequestInclude,
  });
  if (!request) return null;

  const canView =
    actor.role === Role.ADMIN ||
    actor.role === Role.HR ||
    request.employeeId === actor.id ||
    (actor.role === Role.MANAGER && request.employee.managerId === actor.id);
  if (!canView) {
    throw new LeaveRequestError("You do not have permission to view this request.", 403);
  }
  return request;
};

const assertCanReview = async (
  tx: Prisma.TransactionClient,
  requestId: string,
  actor: LeaveActor
) => {
  const request = await tx.leaveRequest.findUnique({
    where: { id: requestId },
    include: {
      employee: { select: { id: true, managerId: true } },
      leaveType: { select: { isPaid: true } },
    },
  });
  if (!request) throw new LeaveRequestError("Leave request not found.", 404);
  if (request.status !== LeaveRequestStatus.PENDING) {
    throw new LeaveRequestError(`Cannot review a request with status ${request.status}.`, 409);
  }
  if (request.employeeId === actor.id) {
    throw new LeaveRequestError("You cannot review your own leave request.", 403);
  }
  if (
    actor.role === Role.MANAGER &&
    request.employee.managerId !== actor.id
  ) {
    throw new LeaveRequestError("Managers may only review requests from their assigned team.", 403);
  }
  if (
    actor.role !== Role.ADMIN &&
    actor.role !== Role.HR &&
    actor.role !== Role.MANAGER
  ) {
    throw new LeaveRequestError("You do not have permission to review leave requests.", 403);
  }
  return request;
};

export const approveLeave = async (
  requestId: string,
  actor: LeaveActor,
  approvalRemarks?: string
) =>
  prisma.$transaction(async (tx) => {
    const request = await assertCanReview(tx, requestId, actor);
    await updateBalancesForRequest(
      tx,
      {
        fromDate: request.fromDate,
        toDate: request.toDate,
        fromSession: request.fromSession,
        toSession: request.toSession,
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        leaveType: request.leaveType,
      },
      "approve"
    );
    const updated = await tx.leaveRequest.update({
      where: { id: requestId },
      data: {
        status: LeaveRequestStatus.APPROVED,
        approvedBy: actor.id,
        approvedAt: new Date(),
        approvalRemarks: approvalRemarks?.trim() || null,
      },
    });
    await tx.leaveApprovalHistory.create({
      data: {
        leaveRequestId: requestId,
        actorId: actor.id,
        action: LeaveApprovalAction.APPROVED,
        remarks: approvalRemarks?.trim() || null,
      },
    });
    return tx.leaveRequest.findUniqueOrThrow({
      where: { id: updated.id },
      include: leaveRequestInclude,
    });
  }, { isolationLevel: "Serializable" });

export const rejectLeave = async (
  requestId: string,
  actor: LeaveActor,
  rejectionReason: string
) =>
  prisma.$transaction(async (tx) => {
    const request = await assertCanReview(tx, requestId, actor);
    await updateBalancesForRequest(
      tx,
      {
        fromDate: request.fromDate,
        toDate: request.toDate,
        fromSession: request.fromSession,
        toSession: request.toSession,
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        leaveType: request.leaveType,
      },
      "release"
    );
    const updated = await tx.leaveRequest.update({
      where: { id: requestId },
      data: {
        status: LeaveRequestStatus.REJECTED,
        rejectionReason: rejectionReason.trim(),
      },
    });
    await tx.leaveApprovalHistory.create({
      data: {
        leaveRequestId: requestId,
        actorId: actor.id,
        action: LeaveApprovalAction.REJECTED,
        remarks: rejectionReason.trim(),
      },
    });
    return tx.leaveRequest.findUniqueOrThrow({
      where: { id: updated.id },
      include: leaveRequestInclude,
    });
  }, { isolationLevel: "Serializable" });

export const cancelLeave = async (requestId: string, actorId: string) =>
  prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findUnique({
      where: { id: requestId },
      include: { leaveType: { select: { isPaid: true } } },
    });
    if (!request) throw new LeaveRequestError("Leave request not found.", 404);
    if (request.employeeId !== actorId) {
      throw new LeaveRequestError("You can only cancel your own leave requests.", 403);
    }
    if (request.status !== LeaveRequestStatus.PENDING) {
      throw new LeaveRequestError("Only pending requests can be cancelled.", 409);
    }
    await updateBalancesForRequest(
      tx,
      {
        fromDate: request.fromDate,
        toDate: request.toDate,
        fromSession: request.fromSession,
        toSession: request.toSession,
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        leaveType: request.leaveType,
      },
      "release"
    );
    const updated = await tx.leaveRequest.update({
      where: { id: requestId },
      data: { status: LeaveRequestStatus.CANCELLED },
    });
    await tx.leaveApprovalHistory.create({
      data: {
        leaveRequestId: requestId,
        actorId,
        action: LeaveApprovalAction.CANCELLED,
      },
    });
    return tx.leaveRequest.findUniqueOrThrow({
      where: { id: updated.id },
      include: leaveRequestInclude,
    });
  }, { isolationLevel: "Serializable" });

export const getLeaveReport = async (
  actor: LeaveActor,
  year: number,
  filters: LeaveRequestFilters = {}
) => {
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new LeaveRequestError("A valid report year is required.", 400);
  }
  const yearStart = parseDate(`${year}-01-01`);
  const yearEnd = parseDate(`${year}-12-31`);
  const baseWhere = requestWhereForActor(actor, filters);
  const requests = await prisma.leaveRequest.findMany({
    where: {
      ...baseWhere,
      AND: [
        ...(Array.isArray(baseWhere.AND)
          ? baseWhere.AND
          : baseWhere.AND
            ? [baseWhere.AND]
            : []),
        { fromDate: { lte: yearEnd }, toDate: { gte: yearStart } },
      ],
    },
    select: {
      status: true,
      totalDays: true,
      fromDate: true,
      toDate: true,
      fromSession: true,
      toSession: true,
      leaveType: { select: { id: true, name: true, code: true } },
    },
  });

  const monthly = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    requests: 0,
    days: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
  }));
  const byLeaveType = new Map<string, {
    leaveTypeId: string;
    name: string;
    code: string;
    requests: number;
    days: number;
    approvedDays: number;
  }>();
  const summary = {
    year,
    requests: requests.length,
    days: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
  };

  for (const request of requests) {
    const monthlyDays = new Map<number, number>();
    for (let month = 1; month <= 12; month++) {
      const monthStart = parseDate(`${year}-${String(month).padStart(2, "0")}-01`);
      const monthEnd = new Date(Date.UTC(year, month, 0));
      const days = [...calculateDaysByYear(
        request,
        monthStart,
        monthEnd
      ).values()].reduce((sum, value) => sum + value, 0);
      if (days > 0) monthlyDays.set(month, days);
    }
    const daysInYear = [...monthlyDays.values()].reduce((sum, value) => sum + value, 0);
    summary.days += daysInYear;
    summary[request.status.toLowerCase() as "pending" | "approved" | "rejected" | "cancelled"]++;

    for (const [month, days] of monthlyDays) {
      const bucket = monthly[month - 1];
      bucket.requests++;
      bucket.days += days;
      bucket[request.status.toLowerCase() as "pending" | "approved" | "rejected" | "cancelled"]++;
    }

    const type = byLeaveType.get(request.leaveType.id) ?? {
      leaveTypeId: request.leaveType.id,
      name: request.leaveType.name,
      code: request.leaveType.code,
      requests: 0,
      days: 0,
      approvedDays: 0,
    };
    type.requests++;
    type.days += daysInYear;
    if (request.status === LeaveRequestStatus.APPROVED) type.approvedDays += daysInYear;
    byLeaveType.set(request.leaveType.id, type);
  }

  return {
    summary,
    monthly,
    byLeaveType: [...byLeaveType.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
};
