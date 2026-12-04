import type { Prisma } from "../generated/prisma/client.js";
import {
  AttendanceStatus,
  EmploymentStatus,
  LeaveRequestStatus,
  PayrollHistoryAction,
  PayrollStatus,
  Role,
} from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";

type SalaryAmounts = {
  basicSalary?: number;
  hra?: number;
  allowances?: number;
  monthlyBonus?: number;
  otherDeductions?: number;
  pfRate?: number | null;
  professionalTax?: number;
};

type PayrollFilters = {
  year?: number;
  month?: number;
  employeeId?: string;
  departmentId?: string;
  status?: string;
  search?: string;
};

type PayrollActor = { id: string; role: Role };

const moneyFields = [
  "basicSalary",
  "hra",
  "allowances",
  "monthlyBonus",
  "otherDeductions",
  "professionalTax",
] as const;

const recordInclude = {
  employee: {
    select: {
      id: true,
      name: true,
      email: true,
      loginId: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  },
  salaryRevision: {
    include: { salaryStructure: { select: { id: true, name: true } } },
  },
  history: {
    include: { actor: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.PayrollRecordInclude;

export class PayrollServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message);
  }
}

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const decimalNumber = (value: unknown) => Number(value ?? 0);

const validateAmount = (value: unknown, label: string, required = false) => {
  if (value === undefined && !required) return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (required && amount <= 0)) {
    throw new PayrollServiceError(
      `${label} must be ${required ? "greater than zero" : "a non-negative number"}.`,
      400
    );
  }
  return roundMoney(amount);
};

const validatePfRate = (value: unknown) => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new PayrollServiceError("PF rate must be between 0 and 100 percent.", 400);
  }
  return rate;
};

const parseDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new PayrollServiceError("Date must use YYYY-MM-DD format.", 400);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new PayrollServiceError("Invalid date.", 400);
  }
  return date;
};

const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (date: Date, count: number) =>
  new Date(date.getTime() + count * 24 * 60 * 60 * 1000);
const monthEnd = (year: number, month: number) => new Date(Date.UTC(year, month, 0));
const periodKey = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, "0")}`;

const parsePeriod = (year: unknown, month: unknown) => {
  const parsedYear = Number(year);
  const parsedMonth = Number(month);
  if (
    !Number.isInteger(parsedYear) ||
    parsedYear < 2000 ||
    parsedYear > 9999 ||
    !Number.isInteger(parsedMonth) ||
    parsedMonth < 1 ||
    parsedMonth > 12
  ) {
    throw new PayrollServiceError("A valid year and month are required.", 400);
  }
  return {
    year: parsedYear,
    month: parsedMonth,
    start: parseDate(`${periodKey(parsedYear, parsedMonth)}-01`),
    end: monthEnd(parsedYear, parsedMonth),
  };
};

const getSettingsDefaults = () => ({
  id: "default",
  companyName: "HR-Central",
  currencyCode: "INR",
  weeklyOffDays: [0, 6],
  lwpDeductionBasis: "GROSS" as const,
});

export const getPayrollSettings = async () =>
  prisma.payrollSettings.upsert({
    where: { id: "default" },
    create: getSettingsDefaults(),
    update: {},
  });

export const updatePayrollSettings = async (
  actorId: string,
  input: {
    companyName?: string;
    companyAddress?: string | null;
    taxRegistrationId?: string | null;
    currencyCode?: string;
    weeklyOffDays?: number[];
    lwpDeductionBasis?: "BASIC" | "GROSS";
  }
) => {
  const data: Prisma.PayrollSettingsUpdateInput = { updatedBy: { connect: { id: actorId } } };
  if (input.companyName !== undefined) {
    const companyName = input.companyName.trim();
    if (!companyName) throw new PayrollServiceError("Company name is required.", 400);
    data.companyName = companyName;
  }
  if (input.companyAddress !== undefined) data.companyAddress = input.companyAddress?.trim() || null;
  if (input.taxRegistrationId !== undefined) data.taxRegistrationId = input.taxRegistrationId?.trim() || null;
  if (input.currencyCode !== undefined) {
    const currencyCode = input.currencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      throw new PayrollServiceError("Currency must be a three-letter ISO code.", 400);
    }
    data.currencyCode = currencyCode;
  }
  if (input.weeklyOffDays !== undefined) {
    if (
      !Array.isArray(input.weeklyOffDays) ||
      input.weeklyOffDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      new Set(input.weeklyOffDays).size !== input.weeklyOffDays.length ||
      input.weeklyOffDays.length >= 7
    ) {
      throw new PayrollServiceError("Select between one and six valid weekly off days.", 400);
    }
    data.weeklyOffDays = input.weeklyOffDays;
  }
  if (input.lwpDeductionBasis !== undefined) {
    if (input.lwpDeductionBasis !== "BASIC" && input.lwpDeductionBasis !== "GROSS") {
      throw new PayrollServiceError("LWP deduction basis must be BASIC or GROSS.", 400);
    }
    data.lwpDeductionBasis = input.lwpDeductionBasis;
  }
  const defaults = getSettingsDefaults();
  const createData = {
    ...defaults,
    companyName: input.companyName?.trim() || defaults.companyName,
    companyAddress: input.companyAddress?.trim() || null,
    taxRegistrationId: input.taxRegistrationId?.trim() || null,
    currencyCode: input.currencyCode?.trim().toUpperCase() || defaults.currencyCode,
    weeklyOffDays: input.weeklyOffDays ?? defaults.weeklyOffDays,
    lwpDeductionBasis: input.lwpDeductionBasis ?? defaults.lwpDeductionBasis,
    updatedById: actorId,
  };
  return prisma.payrollSettings.upsert({
    where: { id: "default" },
    create: createData,
    update: data,
  });
};

const normalizedSalaryAmounts = (input: SalaryAmounts, requireBasic: boolean) => {
  const amounts: Record<string, number | null | undefined> = {};
  for (const field of moneyFields) {
    amounts[field] = validateAmount(
      input[field],
      field === "basicSalary" ? "Basic salary" : field,
      requireBasic && field === "basicSalary"
    );
  }
  amounts.pfRate = validatePfRate(input.pfRate);
  return amounts;
};

export const listSalaryStructures = async () =>
  prisma.salaryStructure.findMany({
    include: { _count: { select: { revisions: true } } },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
  });

export const createSalaryStructure = async (
  actorId: string,
  input: SalaryAmounts & { name: string; description?: string | null }
) => {
  const name = input.name.trim();
  if (!name) throw new PayrollServiceError("Salary structure name is required.", 400);
  const amounts = normalizedSalaryAmounts(input, true);
  try {
    return await prisma.salaryStructure.create({
      data: {
        name,
        description: input.description?.trim() || null,
        basicSalary: amounts.basicSalary!,
        hra: amounts.hra ?? 0,
        allowances: amounts.allowances ?? 0,
        monthlyBonus: amounts.monthlyBonus ?? 0,
        otherDeductions: amounts.otherDeductions ?? 0,
        pfRate: amounts.pfRate,
        professionalTax: amounts.professionalTax ?? 0,
        createdById: actorId,
      },
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      throw new PayrollServiceError("A salary structure with this name already exists.", 409);
    }
    throw error;
  }
};

export const updateSalaryStructure = async (
  id: string,
  input: Partial<SalaryAmounts & { name: string; description: string | null; isActive: boolean }>
) => {
  const existing = await prisma.salaryStructure.findUnique({ where: { id } });
  if (!existing) throw new PayrollServiceError("Salary structure not found.", 404);
  const data: Prisma.SalaryStructureUpdateInput = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new PayrollServiceError("Salary structure name is required.", 400);
    data.name = name;
  }
  if (input.description !== undefined) data.description = input.description?.trim() || null;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  const amounts = normalizedSalaryAmounts(input, false);
  for (const field of moneyFields) {
    if (amounts[field] !== undefined) {
      data[field] = amounts[field] as number;
    }
  }
  if (amounts.pfRate !== undefined) data.pfRate = amounts.pfRate;
  try {
    return await prisma.salaryStructure.update({ where: { id }, data });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      throw new PayrollServiceError("A salary structure with this name already exists.", 409);
    }
    throw error;
  }
};

export const listPayrollEmployees = async (filters: { search?: string; departmentId?: string } = {}) => {
  const search = filters.search?.trim();
  return prisma.user.findMany({
    where: {
      status: true,
      role: { in: [Role.EMPLOYEE, Role.MANAGER] },
      ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { loginId: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      loginId: true,
      joiningDate: true,
      resignationDate: true,
      exitDate: true,
      employmentStatus: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
      salaryRevisions: {
        where: { effectiveTo: null },
        include: { salaryStructure: { select: { id: true, name: true } } },
        orderBy: { effectiveFrom: "desc" },
        take: 1,
      },
    },
    orderBy: { name: "asc" },
  });
};

export const getEmployeeSalaryHistory = async (employeeId: string) => {
  const employee = await prisma.user.findFirst({
    where: {
      id: employeeId,
      role: { in: [Role.EMPLOYEE, Role.MANAGER] },
    },
    select: { id: true, name: true, email: true, loginId: true },
  });
  if (!employee) throw new PayrollServiceError("Employee not found.", 404);
  const history = await prisma.employeeSalary.findMany({
    where: { employeeId },
    include: {
      salaryStructure: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
    },
    orderBy: { effectiveFrom: "desc" },
  });
  return { employee, history };
};

export const assignEmployeeSalary = async (
  actorId: string,
  employeeId: string,
  input: SalaryAmounts & {
    salaryStructureId: string;
    effectiveFrom: string;
    revisionReason?: string;
  }
) => {
  const effectiveFrom = parseDate(input.effectiveFrom);
  if (effectiveFrom.getUTCDate() !== 1) {
    throw new PayrollServiceError("Salary revisions must take effect on the first day of a month.", 400);
  }
  const [employee, structure] = await Promise.all([
    prisma.user.findFirst({
      where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] }, status: true },
      select: { id: true },
    }),
    prisma.salaryStructure.findFirst({ where: { id: input.salaryStructureId, isActive: true } }),
  ]);
  if (!employee) throw new PayrollServiceError("Active employee not found.", 404);
  if (!structure) throw new PayrollServiceError("Active salary structure not found.", 404);

  const amounts = normalizedSalaryAmounts(input, false);
  const revisionData = {
    salaryStructureId: structure.id,
    effectiveFrom,
    basicSalary: amounts.basicSalary ?? decimalNumber(structure.basicSalary),
    hra: amounts.hra ?? decimalNumber(structure.hra),
    allowances: amounts.allowances ?? decimalNumber(structure.allowances),
    monthlyBonus: amounts.monthlyBonus ?? decimalNumber(structure.monthlyBonus),
    otherDeductions: amounts.otherDeductions ?? decimalNumber(structure.otherDeductions),
    pfRate: amounts.pfRate === undefined ? structure.pfRate : amounts.pfRate,
    professionalTax: amounts.professionalTax ?? decimalNumber(structure.professionalTax),
    revisionReason: input.revisionReason?.trim() || null,
    createdById: actorId,
  };

  return prisma.$transaction(async (tx) => {
    const latest = await tx.employeeSalary.findFirst({
      where: { employeeId },
      orderBy: { effectiveFrom: "desc" },
    });
    if (latest && effectiveFrom <= latest.effectiveFrom) {
      throw new PayrollServiceError("A salary revision must start after the latest revision.", 409);
    }
    const payrollAlreadyExists = await tx.payrollRecord.findFirst({
      where: {
        employeeId,
        OR: [
          { year: { gt: effectiveFrom.getUTCFullYear() } },
          {
            year: effectiveFrom.getUTCFullYear(),
            month: { gte: effectiveFrom.getUTCMonth() + 1 },
          },
        ],
      },
      select: { id: true },
    });
    if (payrollAlreadyExists) {
      throw new PayrollServiceError("A payroll record already exists for this or a later month.", 409);
    }

    if (latest && latest.effectiveTo === null) {
      await tx.employeeSalary.update({
        where: { id: latest.id },
        data: { effectiveTo: addDays(effectiveFrom, -1) },
      });
    }
    return tx.employeeSalary.create({
      data: { employeeId, ...revisionData },
      include: { salaryStructure: { select: { id: true, name: true } } },
    });
  });
};

const validateFilters = (filters: PayrollFilters) => {
  if (filters.year !== undefined && (!Number.isInteger(filters.year) || filters.year < 2000 || filters.year > 9999)) {
    throw new PayrollServiceError("Invalid payroll year.", 400);
  }
  if (filters.month !== undefined && (!Number.isInteger(filters.month) || filters.month < 1 || filters.month > 12)) {
    throw new PayrollServiceError("Invalid payroll month.", 400);
  }
  if (filters.status && !Object.values(PayrollStatus).includes(filters.status as PayrollStatus)) {
    throw new PayrollServiceError("Invalid payroll status.", 400);
  }
};

const buildPayrollWhere = (filters: PayrollFilters): Prisma.PayrollRecordWhereInput => {
  validateFilters(filters);
  const where: Prisma.PayrollRecordWhereInput = {};
  if (filters.year !== undefined) where.year = filters.year;
  if (filters.month !== undefined) where.month = filters.month;
  if (filters.employeeId) where.employeeId = filters.employeeId;
  if (filters.status) where.status = filters.status as PayrollStatus;
  if (filters.departmentId) {
    where.employee = { is: { departmentId: filters.departmentId } };
  }
  const search = filters.search?.trim();
  if (search) {
    where.employee = {
      is: {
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

export const listPayrollRecords = async (filters: PayrollFilters = {}) =>
  prisma.payrollRecord.findMany({
    where: buildPayrollWhere(filters),
    include: recordInclude,
    orderBy: [{ employee: { name: "asc" } }, { year: "desc" }, { month: "desc" }],
  });

export const getMyPayrollRecords = async (employeeId: string) =>
  prisma.payrollRecord.findMany({
    where: {
      employeeId,
      status: { in: [PayrollStatus.PROCESSED, PayrollStatus.PAID] },
    },
    include: recordInclude,
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });

const workdayKeys = (year: number, month: number, weeklyOffDays: number[], holidays: Set<string>) => {
  const days: string[] = [];
  for (let cursor = parseDate(`${periodKey(year, month)}-01`); cursor <= monthEnd(year, month); cursor = addDays(cursor, 1)) {
    if (!weeklyOffDays.includes(cursor.getUTCDay()) && !holidays.has(dateKey(cursor))) {
      days.push(dateKey(cursor));
    }
  }
  return days;
};

const leaveFractionOnDate = (
  request: {
    fromDate: Date;
    toDate: Date;
    fromSession: string;
    toSession: string;
  },
  key: string
) => {
  const start = dateKey(request.fromDate);
  const end = dateKey(request.toDate);
  if (key < start || key > end) return 0;
  let fraction = 1;
  if (
    key === start &&
    (request.fromSession === "FIRST_HALF" || request.fromSession === "SECOND_HALF")
  ) fraction -= 0.5;
  if (
    key === end &&
    (request.toSession === "FIRST_HALF" || request.toSession === "SECOND_HALF")
  ) fraction -= 0.5;
  return Math.max(0, fraction);
};

const roundRecord = (record: Record<string, number>) =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [key, roundMoney(value)]));

export const generateMonthlyPayroll = async (
  actorId: string,
  year: number,
  month: number
) => {
  const period = parsePeriod(year, month);
  const localMonth = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
  if (periodKey(year, month) > localMonth) {
    throw new PayrollServiceError("Payroll cannot be generated for a future month.", 400);
  }

  const settings = await getPayrollSettings();
  const weeklyOffDays = Array.isArray(settings.weeklyOffDays)
    ? settings.weeklyOffDays.filter((day): day is number => typeof day === "number")
    : [0, 6];
  const holidays = await prisma.holiday.findMany({
    where: {
      year,
      isMandatory: true,
      date: { gte: period.start, lte: period.end },
    },
    select: { date: true },
  });
  const holidayKeys = new Set(holidays.map(({ date }) => dateKey(date)));
  const periodWorkdays = workdayKeys(year, month, weeklyOffDays, holidayKeys);
  if (!periodWorkdays.length) throw new PayrollServiceError("No working days are configured for this month.", 400);

  const employees = await prisma.user.findMany({
    where: {
      status: true,
      role: { in: [Role.EMPLOYEE, Role.MANAGER] },
      employmentStatus: { in: [EmploymentStatus.ACTIVE, EmploymentStatus.PROBATION, EmploymentStatus.RESIGNED, EmploymentStatus.TERMINATED] },
      OR: [{ joiningDate: null }, { joiningDate: { lte: period.end } }],
    },
    select: {
      id: true,
      name: true,
      email: true,
      loginId: true,
      joiningDate: true,
      resignationDate: true,
      exitDate: true,
      employmentStatus: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
      salaryRevisions: {
        where: {
          effectiveFrom: { lte: period.end },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.start } }],
        },
        include: { salaryStructure: { select: { id: true, name: true } } },
        orderBy: { effectiveFrom: "desc" },
        take: 1,
      },
    },
    orderBy: { name: "asc" },
  });
  const eligible = employees.filter((employee) => {
    const lastEmploymentDay = employee.exitDate ?? employee.resignationDate;
    return !lastEmploymentDay || lastEmploymentDay >= period.start;
  });
  const existing = await prisma.payrollRecord.findMany({
    where: {
      year,
      month,
      employeeId: { in: eligible.map((employee) => employee.id) },
    },
    select: { employeeId: true },
  });
  const existingIds = new Set(existing.map((record) => record.employeeId));
  const toProcess = eligible.filter((employee) => !existingIds.has(employee.id));
  const employeeIds = toProcess.map((employee) => employee.id);
  const attendanceRecords = employeeIds.length
    ? await prisma.attendance.findMany({
        where: {
          employeeId: { in: employeeIds },
          attendanceDate: { gte: period.start, lte: period.end },
        },
        select: { employeeId: true, attendanceDate: true, status: true },
      })
    : [];
  const leaveRequests = employeeIds.length
    ? await prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: employeeIds },
          status: LeaveRequestStatus.APPROVED,
          fromDate: { lte: period.end },
          toDate: { gte: period.start },
        },
        include: { leaveType: { select: { isPaid: true } } },
      })
    : [];
  const attendanceByKey = new Map(
    attendanceRecords.map((record) => [
      `${record.employeeId}:${dateKey(record.attendanceDate)}`,
      record.status,
    ])
  );
  const leavesByEmployee = new Map<string, typeof leaveRequests>();
  for (const leave of leaveRequests) {
    const current = leavesByEmployee.get(leave.employeeId) ?? [];
    current.push(leave);
    leavesByEmployee.set(leave.employeeId, current);
  }

  const now = new Date();
  const generated = await prisma.$transaction(async (tx) => {
    const records = [];
    for (const employee of toProcess) {
      const revision = employee.salaryRevisions[0];
      if (!revision) continue;

      const joiningDate = employee.joiningDate
        ? dateKey(employee.joiningDate) > dateKey(period.start)
          ? dateKey(employee.joiningDate)
          : dateKey(period.start)
        : dateKey(period.start);
      const lastEmploymentDay = employee.exitDate ?? employee.resignationDate;
      const employmentEnd = lastEmploymentDay && dateKey(lastEmploymentDay) < dateKey(period.end)
        ? dateKey(lastEmploymentDay)
        : dateKey(period.end);
      const scheduledDays = periodWorkdays.filter((key) => key >= joiningDate && key <= employmentEnd);
      if (!scheduledDays.length) continue;

      const amounts = {
        basicSalary: 0,
        hra: 0,
        allowances: 0,
        bonus: 0,
        pfDeduction: 0,
        professionalTax: 0,
        otherDeductions: 0,
        unpaidLeaveDeduction: 0,
        attendanceDeduction: 0,
        attendanceDays: 0,
        paidLeaveDays: 0,
        unpaidLeaveDays: 0,
        absentDays: 0,
        unrecordedDays: 0,
      };
      const employeeLeaves = leavesByEmployee.get(employee.id) ?? [];
      const salaryDaily = {
        basic: decimalNumber(revision.basicSalary) / periodWorkdays.length,
        hra: decimalNumber(revision.hra) / periodWorkdays.length,
        allowances: decimalNumber(revision.allowances) / periodWorkdays.length,
        bonus: decimalNumber(revision.monthlyBonus) / periodWorkdays.length,
        otherDeductions: decimalNumber(revision.otherDeductions) / periodWorkdays.length,
        professionalTax: decimalNumber(revision.professionalTax) / periodWorkdays.length,
      };
      const deductionBasisMonthly = settings.lwpDeductionBasis === "BASIC"
        ? decimalNumber(revision.basicSalary)
        : decimalNumber(revision.basicSalary) +
          decimalNumber(revision.hra) +
          decimalNumber(revision.allowances) +
          decimalNumber(revision.monthlyBonus);
      const dailyDeductionBasis = deductionBasisMonthly / periodWorkdays.length;

      for (const key of scheduledDays) {
        const attendance = attendanceByKey.get(`${employee.id}:${key}`);
        const attended = attendance === AttendanceStatus.PRESENT || attendance === AttendanceStatus.LATE
          ? 1
          : attendance === AttendanceStatus.HALF_DAY
            ? 0.5
            : 0;
        let paidLeave = 0;
        let unpaidLeave = 0;
        for (const leave of employeeLeaves) {
          const fraction = leaveFractionOnDate(leave, key);
          if (leave.leaveType.isPaid) paidLeave += fraction;
          else unpaidLeave += fraction;
        }
        const paidFraction = Math.min(1, attended + paidLeave);
        const unpaidLeaveFraction = Math.min(unpaidLeave, Math.max(0, 1 - paidFraction));
        const unpaidRemainder = Math.max(0, 1 - paidFraction - unpaidLeaveFraction);
        const absentFraction = attendance === undefined ? 0 : unpaidRemainder;

        amounts.basicSalary += salaryDaily.basic;
        amounts.hra += salaryDaily.hra;
        amounts.allowances += salaryDaily.allowances;
        amounts.bonus += salaryDaily.bonus;
        amounts.professionalTax += salaryDaily.professionalTax;
        amounts.otherDeductions += salaryDaily.otherDeductions;
        if (revision.pfRate !== null) {
          amounts.pfDeduction += salaryDaily.basic * decimalNumber(revision.pfRate) / 100;
        }
        amounts.attendanceDays += attended;
        amounts.paidLeaveDays += Math.min(paidLeave, Math.max(0, 1 - attended));
        amounts.unpaidLeaveDays += unpaidLeaveFraction;
        amounts.absentDays += absentFraction;
        amounts.unrecordedDays += attendance === undefined ? unpaidRemainder : 0;
        amounts.unpaidLeaveDeduction += dailyDeductionBasis * unpaidLeaveFraction;
        amounts.attendanceDeduction += dailyDeductionBasis * absentFraction;
      }

      const rounded = roundRecord(amounts);
      const grossSalary = roundMoney(
        rounded.basicSalary + rounded.hra + rounded.allowances + rounded.bonus
      );
      const totalDeductions = roundMoney(
        rounded.pfDeduction +
          rounded.professionalTax +
          rounded.otherDeductions +
          rounded.unpaidLeaveDeduction +
          rounded.attendanceDeduction
      );
      const netSalary = roundMoney(grossSalary - totalDeductions);
      const employeeSnapshot = {
        id: employee.id,
        name: employee.name,
        email: employee.email,
        loginId: employee.loginId,
        employmentStatus: employee.employmentStatus,
        department: employee.department?.name ?? null,
        designation: employee.designation?.name ?? null,
      };
      const companySnapshot = {
        companyName: settings.companyName,
        companyAddress: settings.companyAddress,
        taxRegistrationId: settings.taxRegistrationId,
        currencyCode: settings.currencyCode,
      };
      const record = await tx.payrollRecord.create({
        data: {
          employeeId: employee.id,
          salaryRevisionId: revision.id,
          year,
          month,
          status: PayrollStatus.DRAFT,
          scheduledWorkDays: scheduledDays.length,
          attendanceDays: rounded.attendanceDays,
          paidLeaveDays: rounded.paidLeaveDays,
          unpaidLeaveDays: rounded.unpaidLeaveDays,
          absentDays: rounded.absentDays,
          unrecordedDays: rounded.unrecordedDays,
          basicSalary: rounded.basicSalary,
          hra: rounded.hra,
          allowances: rounded.allowances,
          bonus: rounded.bonus,
          grossSalary,
          pfDeduction: rounded.pfDeduction,
          professionalTax: rounded.professionalTax,
          otherDeductions: rounded.otherDeductions,
          unpaidLeaveDeduction: rounded.unpaidLeaveDeduction,
          attendanceDeduction: rounded.attendanceDeduction,
          totalDeductions,
          netSalary,
          salaryStructureName: revision.salaryStructure.name,
          employeeSnapshot,
          companySnapshot,
          createdById: actorId,
        },
      });
      await tx.payrollHistory.create({
        data: {
          payrollRecordId: record.id,
          actorId,
          action: PayrollHistoryAction.GENERATED,
          changes: { year, month, status: PayrollStatus.DRAFT },
        },
      });
      records.push(record);
    }
    return records;
  });

  return {
    year,
    month,
    generatedCount: generated.length,
    existingCount: existingIds.size,
    skippedWithoutSalary: toProcess.length - generated.length,
    records: generated,
  };
};

export const getPayrollReport = async (filters: PayrollFilters) => {
  if (filters.year === undefined || filters.month === undefined) {
    throw new PayrollServiceError("Year and month are required for a payroll summary.", 400);
  }
  const records = await prisma.payrollRecord.findMany({
    where: buildPayrollWhere(filters),
    select: {
      status: true,
      grossSalary: true,
      totalDeductions: true,
      netSalary: true,
    },
  });
  const summary = records.reduce(
    (total, record) => {
      const net = decimalNumber(record.netSalary);
      total.employees++;
      total.gross += decimalNumber(record.grossSalary);
      total.deductions += decimalNumber(record.totalDeductions);
      total.net += net;
      if (record.status === PayrollStatus.PAID) {
        total.paidEmployees++;
        total.paidSalary += net;
      } else {
        total.pendingEmployees++;
        total.pendingSalary += net;
      }
      return total;
    },
    {
      year: filters.year,
      month: filters.month,
      employees: 0,
      gross: 0,
      deductions: 0,
      net: 0,
      paidEmployees: 0,
      paidSalary: 0,
      pendingEmployees: 0,
      pendingSalary: 0,
    }
  );
  return {
    ...summary,
    gross: roundMoney(summary.gross),
    deductions: roundMoney(summary.deductions),
    net: roundMoney(summary.net),
    paidSalary: roundMoney(summary.paidSalary),
    pendingSalary: roundMoney(summary.pendingSalary),
  };
};

export const updatePayrollRecord = async (
  actorId: string,
  id: string,
  changes: Partial<{
    basicSalary: number;
    hra: number;
    allowances: number;
    bonus: number;
    pfDeduction: number;
    professionalTax: number;
    otherDeductions: number;
    unpaidLeaveDeduction: number;
    attendanceDeduction: number;
    notes: string | null;
  }>
) =>
  prisma.$transaction(async (tx) => {
    const existing = await tx.payrollRecord.findUnique({ where: { id } });
    if (!existing) throw new PayrollServiceError("Payroll record not found.", 404);
    if (existing.status !== PayrollStatus.DRAFT) {
      throw new PayrollServiceError("Only draft payroll records can be edited.", 409);
    }
    const data: Prisma.PayrollRecordUpdateInput = {};
    const appliedChanges: Record<string, number | string | null> = {};
    const amountKeys = [
      "basicSalary",
      "hra",
      "allowances",
      "bonus",
      "pfDeduction",
      "professionalTax",
      "otherDeductions",
      "unpaidLeaveDeduction",
      "attendanceDeduction",
    ] as const;
    for (const field of amountKeys) {
      if (changes[field] !== undefined) {
        const value = validateAmount(changes[field], field);
        (data as Record<string, unknown>)[field] = value;
        appliedChanges[field] = value!;
      }
    }
    if (changes.notes !== undefined) {
      data.notes = changes.notes?.trim() || null;
      appliedChanges.notes = data.notes;
    }
    const basicSalary = changes.basicSalary ?? decimalNumber(existing.basicSalary);
    const hra = changes.hra ?? decimalNumber(existing.hra);
    const allowances = changes.allowances ?? decimalNumber(existing.allowances);
    const bonus = changes.bonus ?? decimalNumber(existing.bonus);
    const pfDeduction = changes.pfDeduction ?? decimalNumber(existing.pfDeduction);
    const professionalTax = changes.professionalTax ?? decimalNumber(existing.professionalTax);
    const otherDeductions = changes.otherDeductions ?? decimalNumber(existing.otherDeductions);
    const unpaidLeaveDeduction = changes.unpaidLeaveDeduction ?? decimalNumber(existing.unpaidLeaveDeduction);
    const attendanceDeduction = changes.attendanceDeduction ?? decimalNumber(existing.attendanceDeduction);
    const grossSalary = roundMoney(basicSalary + hra + allowances + bonus);
    const totalDeductions = roundMoney(
      pfDeduction +
        professionalTax +
        otherDeductions +
        unpaidLeaveDeduction +
        attendanceDeduction
    );
    data.grossSalary = grossSalary;
    data.totalDeductions = totalDeductions;
    data.netSalary = roundMoney(grossSalary - totalDeductions);
    await tx.payrollRecord.update({
      where: { id },
      data,
    });
    await tx.payrollHistory.create({
      data: {
        payrollRecordId: id,
        actorId,
        action: PayrollHistoryAction.UPDATED,
        changes: appliedChanges as Prisma.InputJsonObject,
      },
    });
    return tx.payrollRecord.findUniqueOrThrow({
      where: { id },
      include: recordInclude,
    });
  });

const transitionPayroll = async (
  actorId: string,
  id: string,
  from: PayrollStatus,
  to: PayrollStatus,
  action: PayrollHistoryAction
) =>
  prisma.$transaction(async (tx) => {
    const existing = await tx.payrollRecord.findUnique({ where: { id } });
    if (!existing) throw new PayrollServiceError("Payroll record not found.", 404);
    if (existing.status !== from) {
      throw new PayrollServiceError(`Only ${from.toLowerCase()} payroll can be ${to.toLowerCase()}.`, 409);
    }
    const data: Prisma.PayrollRecordUpdateInput = { status: to };
    if (to === PayrollStatus.PROCESSED) data.processedAt = new Date();
    if (to === PayrollStatus.PAID) {
      data.paidAt = new Date();
      data.paidById = actorId;
    }
    await tx.payrollRecord.update({
      where: { id },
      data,
    });
    await tx.payrollHistory.create({
      data: {
        payrollRecordId: id,
        actorId,
        action,
        changes: { from: existing.status, to },
      },
    });
    return tx.payrollRecord.findUniqueOrThrow({
      where: { id },
      include: recordInclude,
    });
  });

export const processPayrollRecord = (actorId: string, id: string) =>
  transitionPayroll(
    actorId,
    id,
    PayrollStatus.DRAFT,
    PayrollStatus.PROCESSED,
    PayrollHistoryAction.PROCESSED
  );

export const markPayrollRecordPaid = (actorId: string, id: string) =>
  transitionPayroll(
    actorId,
    id,
    PayrollStatus.PROCESSED,
    PayrollStatus.PAID,
    PayrollHistoryAction.PAID
  );

export const getPayrollRecordForPayslip = async (
  id: string,
  actor: PayrollActor
) => {
  const record = await prisma.payrollRecord.findUnique({
    where: { id },
    include: recordInclude,
  });
  if (!record) throw new PayrollServiceError("Payslip not found.", 404);
  const isEmployee = actor.role === Role.EMPLOYEE;
  if (isEmployee && record.employeeId !== actor.id) {
    throw new PayrollServiceError("You may only access your own payslips.", 403);
  }
  if (
    isEmployee &&
    record.status !== PayrollStatus.PROCESSED &&
    record.status !== PayrollStatus.PAID
  ) {
    throw new PayrollServiceError("This payslip is not available yet.", 403);
  }
  if (actor.role !== Role.ADMIN && actor.role !== Role.HR && !isEmployee) {
    throw new PayrollServiceError("You do not have permission to access payroll.", 403);
  }
  return record;
};

export const getPayrollHistory = async (id: string) => {
  const record = await prisma.payrollRecord.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!record) throw new PayrollServiceError("Payroll record not found.", 404);
  return prisma.payrollHistory.findMany({
    where: { payrollRecordId: id },
    include: { actor: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "asc" },
  });
};

export const assertPayrollRole = (actor: PayrollActor) => {
  if (actor.role !== Role.ADMIN && actor.role !== Role.HR) {
    throw new PayrollServiceError("Only Admin or HR can manage payroll.", 403);
  }
};
