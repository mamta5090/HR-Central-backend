import { Role } from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";
import { getPayrollReport } from "./payroll.service.js";
import { getRecruitmentDashboard } from "./recruitment.service.js";
import { getOnboardingDashboard } from "./onboarding.service.js";

const TIME_ZONE = "Asia/Kolkata";

const dateKey = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const dayRange = (key: string) => {
  const start = new Date(`${key}T00:00:00.000Z`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "EM";

const formatDay = (value: Date) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
  }).format(value);

const formatRange = (from: Date, to: Date) => {
  if (from.getTime() === to.getTime()) return formatDay(from);
  return `${formatDay(from)} - ${formatDay(to)}`;
};

const employeeSelect = { id: true, name: true, loginId: true } as const;

type DashboardOptions = {
  year?: number;
  month?: number;
};

export const getDashboardSummary = async (options: DashboardOptions = {}) => {
  const now = new Date();
  const year = options.year ?? now.getFullYear();
  const month = options.month ?? now.getMonth() + 1;
  const todayKey = dateKey(now);
  const { start: dayStart, end: dayEnd } = dayRange(todayKey);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 1));
  const staffRoles: Role[] = [Role.EMPLOYEE, Role.MANAGER];

  const [
    totalEmployees,
    activeEmployees,
    newThisMonth,
    pendingLeave,
    approvedLeave,
    rejectedLeave,
    totalLeave,
    leaveTodayRaw,
    attendanceByStatus,
    attendanceTotals,
    payroll,
    recruitment,
    onboarding,
    upcomingHolidays,
    recentLeave,
    inactiveEmployees,
    onboardingEmployees,
    payrollSettings,
  ] = await Promise.all([
    prisma.user.count({ where: { role: { in: staffRoles } } }),
    prisma.user.count({ where: { role: { in: staffRoles }, status: true } }),
    prisma.user.count({
      where: {
        role: { in: staffRoles },
        createdAt: { gte: monthStart, lt: monthEnd },
      },
    }),
    prisma.leaveRequest.count({ where: { status: "PENDING" } }),
    prisma.leaveRequest.count({ where: { status: "APPROVED" } }),
    prisma.leaveRequest.count({ where: { status: "REJECTED" } }),
    prisma.leaveRequest.count(),
    prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        fromDate: { lt: dayEnd },
        toDate: { gte: dayStart },
      },
      select: {
        employeeId: true,
        employee: { select: employeeSelect },
        fromDate: true,
        toDate: true,
      },
      orderBy: { fromDate: "asc" },
      take: 50,
    }),
    prisma.attendance.groupBy({
      by: ["status"],
      where: { attendanceDate: dayStart },
      _count: { _all: true },
    }),
    prisma.attendance.aggregate({
      where: { attendanceDate: dayStart },
      _sum: { workingMinutes: true },
    }),
    getPayrollReport({ year, month }),
    getRecruitmentDashboard({}),
    getOnboardingDashboard(),
    prisma.holiday.findMany({
      where: { date: { gte: dayStart } },
      orderBy: { date: "asc" },
      take: 5,
    }),
    prisma.leaveRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        employee: { select: employeeSelect },
        leaveType: { select: { id: true, name: true, code: true } },
      },
    }),
    prisma.user.findMany({
      where: { role: { in: staffRoles }, status: false },
      select: { ...employeeSelect, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
    prisma.employeeOnboarding.findMany({
      where: { status: "IN_PROGRESS" },
      include: { employee: { select: employeeSelect } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.payrollSettings.findUnique({
      where: { id: "default" },
      select: { currencyCode: true },
    }),
  ]);

  const attendanceCounts = new Map(
    attendanceByStatus.map((item) => [item.status, item._count._all])
  );
  const onLeaveToday = leaveTodayRaw
    .filter(
      (item, index, list) =>
        list.findIndex((entry) => entry.employeeId === item.employeeId) === index
    )
    .slice(0, 10);

  return {
    employees: {
      total: totalEmployees,
      active: activeEmployees,
      inactive: totalEmployees - activeEmployees,
      newThisMonth,
      onLeaveToday: onLeaveToday.length,
    },
    employeeStatus: {
      onLeave: onLeaveToday.map((item) => ({
        id: item.employee.id,
        name: item.employee.name,
        initials: initials(item.employee.name),
        subtitle: `Leave ${formatRange(item.fromDate, item.toDate)}`,
      })),
      inactive: inactiveEmployees.map((item) => ({
        id: item.id,
        name: item.name,
        initials: initials(item.name),
        subtitle: `Employee ID ${item.loginId}`,
      })),
      onboarding: onboardingEmployees.map((item) => ({
        id: item.employee.id,
        name: item.employee.name,
        initials: initials(item.employee.name),
        subtitle: `Joining ${formatDay(item.joiningDate)}`,
      })),
    },
    leave: {
      pending: pendingLeave,
      approved: approvedLeave,
      rejected: rejectedLeave,
      total: totalLeave,
      recent: recentLeave.map((item) => ({
        id: item.id,
        employeeName: item.employee.name,
        employeeInitials: initials(item.employee.name),
        leaveType: item.leaveType.name,
        fromDate: item.fromDate.toISOString(),
        toDate: item.toDate.toISOString(),
        totalDays: Number(item.totalDays),
        status: item.status,
      })),
    },
    attendance: {
      date: todayKey,
      present: attendanceCounts.get("PRESENT") ?? 0,
      late: attendanceCounts.get("LATE") ?? 0,
      halfDay: attendanceCounts.get("HALF_DAY") ?? 0,
      absent: attendanceCounts.get("ABSENT") ?? 0,
      onLeave: attendanceCounts.get("ON_LEAVE") ?? 0,
      workingMinutes: attendanceTotals._sum.workingMinutes ?? 0,
    },
    payroll: {
      ...payroll,
      currencyCode: payrollSettings?.currencyCode ?? "INR",
    },
    recruitment,
    onboarding,
    upcomingHolidays: upcomingHolidays.map((holiday) => ({
      id: holiday.id,
      title: holiday.title,
      date: holiday.date.toISOString(),
      category: holiday.category,
    })),
  };
};
