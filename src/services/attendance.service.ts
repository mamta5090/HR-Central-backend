import type { Prisma } from "../generated/prisma/client.js";
import { AttendanceStatus, Role } from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";

const TIME_ZONE = "Asia/Kolkata";
const LATE_AFTER_MINUTES = 9 * 60 + 30;

export class AttendanceServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message);
  }
}

type AttendanceFilters = {
  date?: string;
  month?: string;
  employeeId?: string;
  departmentId?: string;
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
};

const attendanceInclude = {
  employee: {
    select: {
      id: true,
      name: true,
      loginId: true,
      email: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.AttendanceInclude;

const dateKey = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
};

const parseDateKey = (value: string): Date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AttendanceServiceError("Date must use YYYY-MM-DD format.", 400);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new AttendanceServiceError("Invalid attendance date.", 400);
  }
  return date;
};

const parseMonthKey = (value: string): { start: Date; end: Date; month: string } => {
  if (!/^\d{4}-\d{2}$/.test(value)) {
    throw new AttendanceServiceError("Month must use YYYY-MM format.", 400);
  }
  const start = parseDateKey(`${value}-01`);
  const [year, month] = value.split("-").map(Number);
  const end = new Date(Date.UTC(year, month, 1));
  if (start.getUTCMonth() + 1 !== month || start.getUTCFullYear() !== year) {
    throw new AttendanceServiceError("Invalid attendance month.", 400);
  }
  return { start, end, month: value };
};

const nextDate = (date: Date): Date =>
  new Date(date.getTime() + 24 * 60 * 60 * 1000);

const statusForCheckIn = (checkInAt: Date): AttendanceStatus => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(checkInAt);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return hour * 60 + minute >= LATE_AFTER_MINUTES
    ? AttendanceStatus.LATE
    : AttendanceStatus.PRESENT;
};

const minutesBetween = (start: Date | null, end: Date | null): number => {
  if (!start || !end) return 0;
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000));
};

const getWorkingMinutes = (
  record: { checkInAt: Date | null; checkOutAt: Date | null; workingMinutes: number },
  now = new Date()
): number =>
  record.checkOutAt
    ? record.workingMinutes
    : record.checkInAt
      ? minutesBetween(record.checkInAt, now)
      : record.workingMinutes;

const toAttendanceDto = <T extends {
  id: string;
  employeeId: string;
  attendanceDate: Date;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  workingMinutes: number;
  status: AttendanceStatus;
  notes: string | null;
  employee?: unknown;
}>(record: T) => ({
  ...record,
  attendanceDate: record.attendanceDate.toISOString().slice(0, 10),
  workingMinutes: getWorkingMinutes(record),
});

const emptySummary = () => ({
  present: 0,
  late: 0,
  halfDay: 0,
  absent: 0,
  onLeave: 0,
  workingMinutes: 0,
});

const summarize = (
  records: Array<{ status: AttendanceStatus; workingMinutes: number }>,
  onLeaveDays = 0
) => {
  const summary = emptySummary();
  for (const record of records) {
    if (record.status === AttendanceStatus.PRESENT) summary.present++;
    if (record.status === AttendanceStatus.LATE) summary.late++;
    if (record.status === AttendanceStatus.HALF_DAY) summary.halfDay++;
    if (record.status === AttendanceStatus.ABSENT) summary.absent++;
    if (record.status === AttendanceStatus.ON_LEAVE) summary.onLeave++;
    summary.workingMinutes += record.workingMinutes;
  }
  summary.onLeave += onLeaveDays;
  return summary;
};

const employeeScope = (managerId?: string): Prisma.UserWhereInput => ({
  role: { in: [Role.EMPLOYEE, Role.MANAGER] },
  ...(managerId ? { managerId } : {}),
});

const buildAttendanceWhere = (
  filters: AttendanceFilters,
  managerId?: string
): Prisma.AttendanceWhereInput => {
  const where: Prisma.AttendanceWhereInput = {
    employee: { is: employeeScope(managerId) },
  };
  if (filters.employeeId) where.employeeId = filters.employeeId;
  if (filters.departmentId) {
    where.employee = {
      is: {
        ...employeeScope(managerId),
        departmentId: filters.departmentId,
      },
    };
  }
  if (filters.date) {
    const start = parseDateKey(filters.date);
    where.attendanceDate = { equals: start };
  } else if (filters.month) {
    const { start, end } = parseMonthKey(filters.month);
    where.attendanceDate = { gte: start, lt: end };
  }
  if (filters.status) {
    if (!Object.values(AttendanceStatus).includes(filters.status as AttendanceStatus)) {
      throw new AttendanceServiceError("Invalid attendance status.", 400);
    }
    where.status = filters.status as AttendanceStatus;
  }
  const search = filters.search?.trim();
  if (search) {
    where.employee = {
      is: {
        ...employeeScope(managerId),
        ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { loginId: { contains: search, mode: "insensitive" } },
        ],
      },
    };
  }
  return where;
};

const pagination = (filters: AttendanceFilters) => {
  const page = Math.max(1, Number.isInteger(filters.page) ? Number(filters.page) : 1);
  const limit = Math.min(100, Math.max(1, Number.isInteger(filters.limit) ? Number(filters.limit) : 25));
  return { page, limit, skip: (page - 1) * limit };
};

const leaveDayKeys = (
  request: {
    fromDate: Date;
    toDate: Date;
    fromSession: string;
    toSession: string;
  },
  monthStart: Date,
  monthEnd: Date
): Map<string, number> => {
  const from = new Date(`${request.fromDate.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const to = new Date(`${request.toDate.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const days = new Map<string, number>();
  for (let cursor = from; cursor <= to; cursor = nextDate(cursor)) {
    if (cursor < monthStart || cursor >= monthEnd) continue;
    const weekday = cursor.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    days.set(cursor.toISOString().slice(0, 10), 1);
  }
  if (request.fromSession !== "FULL_DAY") {
    const key = from.toISOString().slice(0, 10);
    if (days.has(key)) days.set(key, 0.5);
  }
  if (request.toSession !== "FULL_DAY") {
    const key = to.toISOString().slice(0, 10);
    if (days.has(key)) days.set(key, 0.5);
  }
  return days;
};

const getApprovedLeaveDays = async (
  employeeIds: string[],
  start: Date,
  end: Date,
  attendanceDateKeys: Set<string>
): Promise<{ dateKeys: string[]; totalDays: number }> => {
  if (employeeIds.length === 0) return { dateKeys: [], totalDays: 0 };
  const requests = await prisma.leaveRequest.findMany({
    where: {
      employeeId: { in: employeeIds },
      status: "APPROVED",
      fromDate: { lt: end },
      toDate: { gte: start },
    },
    select: {
      fromDate: true,
      toDate: true,
      fromSession: true,
      toSession: true,
    },
  });
  const days = new Map<string, number>();
  for (const request of requests) {
    for (const [key, count] of leaveDayKeys(request, start, end)) {
      if (!attendanceDateKeys.has(key)) {
        days.set(key, Math.max(days.get(key) ?? 0, count));
      }
    }
  }
  return {
    dateKeys: [...days.keys()].sort(),
    totalDays: [...days.values()].reduce((total, count) => total + count, 0),
  };
};

const getDailyReport = async (
  filters: AttendanceFilters,
  managerId?: string
) => {
  const date = filters.date || dateKey(new Date());
  const dateValue = parseDateKey(date);
  const dayEnd = nextDate(dateValue);
  const employeeWhere: Prisma.UserWhereInput = {
    ...employeeScope(managerId),
    status: true,
    ...(filters.employeeId ? { id: filters.employeeId } : {}),
    ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    ...(filters.search?.trim()
      ? {
          OR: [
            { name: { contains: filters.search.trim(), mode: "insensitive" } },
            { email: { contains: filters.search.trim(), mode: "insensitive" } },
            { loginId: { contains: filters.search.trim(), mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const employees = await prisma.user.findMany({
    where: employeeWhere,
    select: {
      id: true,
      name: true,
      loginId: true,
      email: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
    },
    orderBy: { name: "asc" },
  });
  const employeeIds = employees.map((employee) => employee.id);
  const records = await prisma.attendance.findMany({
    where: {
      employeeId: { in: employeeIds },
      attendanceDate: { equals: dateValue },
      ...(filters.status && filters.status !== AttendanceStatus.ON_LEAVE
        ? { status: filters.status as AttendanceStatus }
        : {}),
    },
    include: attendanceInclude,
    orderBy: { employee: { name: "asc" } },
  });
  const recordedIds = new Set(records.map((record) => record.employeeId));
  const leaveRequests = employeeIds.length
    ? await prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: "APPROVED",
          fromDate: { lt: dayEnd },
          toDate: { gte: dateValue },
        },
        select: {
          employeeId: true,
          fromDate: true,
          toDate: true,
          fromSession: true,
          toSession: true,
        },
      })
    : [];
  const onLeaveIds = new Set(
    leaveRequests
      .filter((request) => {
        const leaveDays = leaveDayKeys(request, dateValue, dayEnd);
        return leaveDays.has(date);
      })
      .map((request) => request.employeeId)
      .filter((id) => !recordedIds.has(id))
  );
  const virtualLeaveRows = employees
    .filter((employee) => onLeaveIds.has(employee.id))
    .filter(() => !filters.status || filters.status === AttendanceStatus.ON_LEAVE)
    .map((employee) => ({
      id: null,
      employeeId: employee.id,
      attendanceDate: date,
      checkInAt: null,
      checkOutAt: null,
      workingMinutes: 0,
      status: AttendanceStatus.ON_LEAVE,
      notes: null,
      employee,
      isVirtual: true,
    }));
  const actualRows = records
    .filter((record) => !filters.status || record.status === filters.status)
    .map((record) => ({ ...toAttendanceDto(record), isVirtual: false }));
  const items = [...actualRows, ...virtualLeaveRows].sort((a, b) =>
    a.employee.name.localeCompare(b.employee.name)
  );
  const { page, limit, skip } = pagination(filters);
  const summary = summarize(items, 0);
  return {
    items: items.slice(skip, skip + limit),
    pagination: { page, limit, total: items.length, totalPages: Math.ceil(items.length / limit) },
    summary,
    date,
  };
};

export const getTodayAttendance = async (employeeId: string) => {
  const date = dateKey(new Date());
  const attendanceDate = parseDateKey(date);
  const record = await prisma.attendance.findUnique({
    where: { employeeId_attendanceDate: { employeeId, attendanceDate } },
    include: attendanceInclude,
  });
  const activeRecord = record ?? await prisma.attendance.findFirst({
    where: { employeeId, checkInAt: { not: null }, checkOutAt: null },
    include: attendanceInclude,
    orderBy: { checkInAt: "desc" },
  });
  if (activeRecord) {
    const attendance = toAttendanceDto(activeRecord);
    return { status: activeRecord.status, attendance, workingMinutes: attendance.workingMinutes };
  }
  const leave = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: "APPROVED",
      fromDate: { lt: nextDate(attendanceDate) },
      toDate: { gte: attendanceDate },
    },
    select: {
      id: true,
      fromDate: true,
      toDate: true,
      fromSession: true,
      toSession: true,
    },
  });
  const isOnLeave = leave
    ? leaveDayKeys(leave, attendanceDate, nextDate(attendanceDate)).has(date)
    : false;
  return {
    status: isOnLeave ? AttendanceStatus.ON_LEAVE : "NOT_MARKED",
    attendance: null,
    workingMinutes: 0,
  };
};

export const getMyAttendance = async (employeeId: string, monthInput?: string) => {
  const currentMonth = dateKey(new Date()).slice(0, 7);
  const { start, end, month } = parseMonthKey(monthInput || currentMonth);
  const records = await prisma.attendance.findMany({
    where: { employeeId, attendanceDate: { gte: start, lt: end } },
    include: attendanceInclude,
    orderBy: { attendanceDate: "desc" },
  });
  const recordDateKeys = new Set(
    records.map((record) => record.attendanceDate.toISOString().slice(0, 10))
  );
  const leave = await getApprovedLeaveDays([employeeId], start, end, recordDateKeys);
  return {
    month,
    items: records.map(toAttendanceDto),
    leaveDates: leave.dateKeys,
    summary: summarize(records.map((record) => ({
      status: record.status,
      workingMinutes: getWorkingMinutes(record),
    })), leave.totalDays),
  };
};

export const listAttendance = async (
  filters: AttendanceFilters,
  managerId?: string
) => {
  if (
    filters.status &&
    !Object.values(AttendanceStatus).includes(filters.status as AttendanceStatus)
  ) {
    throw new AttendanceServiceError("Invalid attendance status.", 400);
  }
  if (filters.date || !filters.month) return getDailyReport(filters, managerId);
  const where = buildAttendanceWhere(filters, managerId);
  const { page, limit, skip } = pagination(filters);
  const [items, total, groups, hours] = await Promise.all([
    prisma.attendance.findMany({
      where,
      include: attendanceInclude,
      orderBy: [{ attendanceDate: "desc" }, { employee: { name: "asc" } }],
      skip,
      take: limit,
    }),
    prisma.attendance.count({ where }),
    prisma.attendance.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
    }),
    prisma.attendance.aggregate({ where, _sum: { workingMinutes: true } }),
  ]);
  const summary = emptySummary();
  for (const group of groups) {
    if (group.status === AttendanceStatus.PRESENT) summary.present = group._count._all;
    if (group.status === AttendanceStatus.LATE) summary.late = group._count._all;
    if (group.status === AttendanceStatus.HALF_DAY) summary.halfDay = group._count._all;
    if (group.status === AttendanceStatus.ABSENT) summary.absent = group._count._all;
    if (group.status === AttendanceStatus.ON_LEAVE) summary.onLeave = group._count._all;
  }
  summary.workingMinutes = hours._sum.workingMinutes ?? 0;
  return {
    items: items.map(toAttendanceDto),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    summary,
    month: filters.month,
  };
};

export const getMonthlyAttendanceReport = async (monthInput: string) => {
  const { start, end, month } = parseMonthKey(monthInput);
  const where: Prisma.AttendanceWhereInput = {
    attendanceDate: { gte: start, lt: end },
    employee: { is: { role: { in: [Role.EMPLOYEE, Role.MANAGER] } } },
  };
  const records = await prisma.attendance.findMany({
    where,
    include: attendanceInclude,
  });
  const employees = await prisma.user.findMany({
    where: { role: { in: [Role.EMPLOYEE, Role.MANAGER] }, status: true },
    select: { id: true },
  });
  const employeeIds = employees.map((employee) => employee.id);
  const recordDateKeys = new Set(
    records.map((record) => `${record.employeeId}:${record.attendanceDate.toISOString().slice(0, 10)}`)
  );
  const requests = employeeIds.length
    ? await prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: "APPROVED",
          fromDate: { lt: end },
          toDate: { gte: start },
        },
        select: {
          employeeId: true,
          fromDate: true,
          toDate: true,
          fromSession: true,
          toSession: true,
        },
      })
    : [];
  const leaveDayCounts = new Map<string, number>();
  for (const request of requests) {
    for (const [key, count] of leaveDayKeys(request, start, end)) {
      if (!recordDateKeys.has(`${request.employeeId}:${key}`)) {
        const scopedKey = `${request.employeeId}:${key}`;
        leaveDayCounts.set(scopedKey, Math.max(leaveDayCounts.get(scopedKey) ?? 0, count));
      }
    }
  }
  const summary = summarize(
    records.map((record) => ({
      status: record.status,
      workingMinutes: getWorkingMinutes(record),
    })),
    [...leaveDayCounts.values()].reduce((total, days) => total + days, 0)
  );
  return {
    month,
    summary,
    employeeCount: employees.length,
    items: records.map(toAttendanceDto),
  };
};

export const checkIn = async (employeeId: string) => {
  const checkInAt = new Date();
  const attendanceDate = parseDateKey(dateKey(checkInAt));
  const activeRecord = await prisma.attendance.findFirst({
    where: { employeeId, checkInAt: { not: null }, checkOutAt: null },
    orderBy: { checkInAt: "desc" },
  });
  if (activeRecord) {
    throw new AttendanceServiceError(
      "You are already checked in. Check out before checking in again.",
      409
    );
  }
  const existing = await prisma.attendance.findUnique({
    where: { employeeId_attendanceDate: { employeeId, attendanceDate } },
  });
  if (existing?.checkInAt) {
    throw new AttendanceServiceError(
      "Attendance for today is already complete.",
      409
    );
  }
  if (existing) {
    const result = await prisma.attendance.updateMany({
      where: { id: existing.id, checkInAt: null },
      data: { checkInAt, checkOutAt: null, workingMinutes: 0, status: statusForCheckIn(checkInAt) },
    });
    if (result.count !== 1) {
      throw new AttendanceServiceError("Attendance has already been checked in.", 409);
    }
    const updated = await prisma.attendance.findUniqueOrThrow({
      where: { id: existing.id },
      include: attendanceInclude,
    });
    return toAttendanceDto(updated);
  }
  try {
    const created = await prisma.attendance.create({
      data: {
        employeeId,
        attendanceDate,
        checkInAt,
        status: statusForCheckIn(checkInAt),
      },
      include: attendanceInclude,
    });
    return toAttendanceDto(created);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new AttendanceServiceError("An attendance record already exists for today.", 409);
    }
    throw error;
  }
};

export const checkOut = async (employeeId: string) => {
  const existing = await prisma.attendance.findFirst({
    where: { employeeId, checkInAt: { not: null }, checkOutAt: null },
    orderBy: { checkInAt: "desc" },
  });
  if (!existing?.checkInAt) {
    throw new AttendanceServiceError("You must check in before checking out.", 409);
  }
  const checkOutAt = new Date();
  const result = await prisma.attendance.updateMany({
    where: { id: existing.id, checkOutAt: null },
    data: {
      checkOutAt,
      workingMinutes: minutesBetween(existing.checkInAt, checkOutAt),
    },
  });
  if (result.count !== 1) {
    throw new AttendanceServiceError("You are already checked out for this attendance.", 409);
  }
  const updated = await prisma.attendance.findUniqueOrThrow({
    where: { id: existing.id },
    include: attendanceInclude,
  });
  return toAttendanceDto(updated);
};

const parseTimestamp = (value: unknown, field: string): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new AttendanceServiceError(`${field} must be a valid timestamp.`, 400);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AttendanceServiceError(`${field} must be a valid timestamp.`, 400);
  }
  return parsed;
};

const validateEmployee = async (employeeId: string) => {
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] } },
    select: { id: true },
  });
  if (!employee) throw new AttendanceServiceError("Employee not found.", 404);
};

const validateTimes = (checkInAt: Date | null, checkOutAt: Date | null) => {
  if (checkOutAt && !checkInAt) {
    throw new AttendanceServiceError("A check-in time is required when a check-out time is set.", 400);
  }
  if (checkInAt && checkOutAt && checkOutAt <= checkInAt) {
    throw new AttendanceServiceError("Check-out must be later than check-in.", 400);
  }
};

export const createManualAttendance = async (input: {
  employeeId: string;
  date: string;
  checkInAt?: unknown;
  checkOutAt?: unknown;
  status: AttendanceStatus;
  notes?: string | null;
}) => {
  await validateEmployee(input.employeeId);
  const attendanceDate = parseDateKey(input.date);
  const checkInAt = parseTimestamp(input.checkInAt, "checkInAt") ?? null;
  const checkOutAt = parseTimestamp(input.checkOutAt, "checkOutAt") ?? null;
  validateTimes(checkInAt, checkOutAt);
  try {
    const record = await prisma.attendance.create({
      data: {
        employeeId: input.employeeId,
        attendanceDate,
        checkInAt,
        checkOutAt,
        workingMinutes: minutesBetween(checkInAt, checkOutAt),
        status: input.status,
        notes: input.notes?.trim() || null,
      },
      include: attendanceInclude,
    });
    return toAttendanceDto(record);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new AttendanceServiceError("An attendance record already exists for this employee and date.", 409);
    }
    throw error;
  }
};

export const updateAttendance = async (
  id: string,
  input: {
    employeeId?: string;
    date?: string;
    checkInAt?: unknown;
    checkOutAt?: unknown;
    status?: AttendanceStatus;
    notes?: string | null;
  }
) => {
  const existing = await prisma.attendance.findUnique({ where: { id } });
  if (!existing) throw new AttendanceServiceError("Attendance record not found.", 404);
  const employeeId = input.employeeId ?? existing.employeeId;
  await validateEmployee(employeeId);
  const attendanceDate = input.date ? parseDateKey(input.date) : existing.attendanceDate;
  const checkInAt = parseTimestamp(input.checkInAt, "checkInAt") ?? (
    input.checkInAt === null || input.checkInAt === "" ? null : existing.checkInAt
  );
  const checkOutAt = parseTimestamp(input.checkOutAt, "checkOutAt") ?? (
    input.checkOutAt === null || input.checkOutAt === "" ? null : existing.checkOutAt
  );
  validateTimes(checkInAt, checkOutAt);
  try {
    const updated = await prisma.attendance.update({
      where: { id },
      data: {
        employeeId,
        attendanceDate,
        checkInAt,
        checkOutAt,
        workingMinutes: minutesBetween(checkInAt, checkOutAt),
        ...(input.status ? { status: input.status } : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      },
      include: attendanceInclude,
    });
    return toAttendanceDto(updated);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new AttendanceServiceError("An attendance record already exists for this employee and date.", 409);
    }
    throw error;
  }
};
