import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "../generated/prisma/client.js";
import {
  ApplicationStatus,
  EmploymentStatus,
  InterviewStatus,
  JobStatus,
  JobType,
  Role,
} from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";
import {
  deletePrivateResume,
  downloadPrivateResume,
  uploadPrivateResume,
} from "./s3.service.js";
import { initializeEmployeeLeaveBalances } from "./employeeOnboarding.service.js";
import {
  createOnboardingInTransaction,
  notifyNewEmployeeOnboarding,
} from "./onboarding.service.js";
import { sendEmployeeLoginIdEmail } from "./email.service.js";
import { generateEmployeeLoginId } from "../utils/generateLoginId.js";

type Actor = { id: string; role: Role };
type Query = Record<string, unknown>;

export class RecruitmentServiceError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
  }
}

const jobTypes = Object.values(JobType);
const jobStatuses = Object.values(JobStatus);
const applicationStatuses = Object.values(ApplicationStatus);
const interviewStatuses = Object.values(InterviewStatus);
const adminRoles = new Set<Role>([Role.ADMIN, Role.HR]);
const pageParams = (query: Query) => {
  const page = Math.max(1, Number.parseInt(String(query.page || "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit || "20"), 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
const isUniqueConflict = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2002";

const parseDateOnly = (value: unknown, label: string): Date | null => {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return value;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RecruitmentServiceError(`${label} must use YYYY-MM-DD format.`, 400);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RecruitmentServiceError(`${label} is invalid.`, 400);
  }
  return parsed;
};

const parseDateTime = (value: unknown, label: string): Date => {
  if (typeof value !== "string" || !value.trim()) {
    throw new RecruitmentServiceError(`${label} is required.`, 400);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new RecruitmentServiceError(`${label} is invalid.`, 400);
  }
  return parsed;
};

const parseExperience = (value: unknown, fallback?: number): number => {
  if (value === undefined && fallback !== undefined) return fallback;
  const years = Number(value);
  if (!Number.isFinite(years) || years < 0 || years > 80) {
    throw new RecruitmentServiceError("Experience must be between 0 and 80 years.", 400);
  }
  return Math.round(years * 100) / 100;
};

const parseSkills = (value: unknown, fallback: string[] = []): string[] => {
  const source = value === undefined ? fallback : value;
  const skills = Array.isArray(source)
    ? source
    : typeof source === "string"
      ? source.split(",")
      : null;
  if (!skills || skills.length > 40 || skills.some((skill) => typeof skill !== "string")) {
    throw new RecruitmentServiceError("Skills must be a list of up to 40 values.", 400);
  }
  const normalized = skills.map((skill) => skill.trim()).filter(Boolean);
  if (normalized.some((skill) => skill.length > 80)) {
    throw new RecruitmentServiceError("Each skill must be 80 characters or fewer.", 400);
  }
  return [...new Set(normalized)];
};

const dateFilters = (query: Query): Prisma.DateTimeFilter => {
  const start = parseDateOnly(query.fromDate, "Start date");
  const end = parseDateOnly(query.toDate, "End date");
  if (start && end && start > end) {
    throw new RecruitmentServiceError("Start date must not be after end date.", 400);
  }
  return {
    ...(start ? { gte: start } : {}),
    ...(end ? { lt: new Date(end.getTime() + 24 * 60 * 60 * 1000) } : {}),
  };
};

const jobSummary = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  _count: { select: { applications: true } },
} satisfies Prisma.JobPostingInclude;

const publicJobSummary = {
  department: { select: { id: true, name: true } },
  designation: { select: { id: true, name: true } },
} satisfies Prisma.JobPostingInclude;

const candidateSummary = {
  id: true,
  name: true,
  email: true,
  phone: true,
  experienceYears: true,
  skills: true,
  resumeName: true,
  resumeMimeType: true,
} satisfies Prisma.CandidateSelect;

const applicationInclude = {
  candidate: { select: candidateSummary },
  job: {
    select: {
      id: true,
      title: true,
      location: true,
      jobType: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  },
  history: {
    include: { actor: { select: { id: true, name: true, role: true } } },
    orderBy: { createdAt: "desc" as const },
  },
  interviews: {
    include: { interviewer: { select: { id: true, name: true, email: true } } },
    orderBy: { scheduledAt: "desc" as const },
  },
  convertedEmployee: { select: { id: true, name: true, email: true, loginId: true } },
} satisfies Prisma.JobApplicationInclude;

const ensureJobRelations = async (departmentId: string, designationId: string) => {
  const [department, designation] = await Promise.all([
    prisma.department.findFirst({ where: { id: departmentId, status: true }, select: { id: true } }),
    prisma.designation.findFirst({
      where: { id: designationId, status: true },
      select: { id: true, departmentId: true },
    }),
  ]);
  if (!department) throw new RecruitmentServiceError("Active department not found.", 400);
  if (!designation) throw new RecruitmentServiceError("Active designation not found.", 400);
  if (designation.departmentId && designation.departmentId !== departmentId) {
    throw new RecruitmentServiceError("Designation does not belong to the selected department.", 400);
  }
};

const normalizeJob = async (
  body: Query,
  actorId: string,
  existing?: {
    title: string;
    description: string;
    location: string;
    jobType: JobType;
    salaryMin: Prisma.Decimal | null;
    salaryMax: Prisma.Decimal | null;
    status: JobStatus;
    deadline: Date | null;
    departmentId: string;
    designationId: string;
    publishedAt: Date | null;
  }
): Promise<Prisma.JobPostingUncheckedCreateInput> => {
  const value = (key: string, fallback?: unknown) =>
    Object.prototype.hasOwnProperty.call(body, key) ? body[key] : fallback;
  const title = text(value("title", existing?.title));
  const description = text(value("description", existing?.description));
  const location = text(value("location", existing?.location));
  const departmentId = text(value("departmentId", existing?.departmentId));
  const designationId = text(value("designationId", existing?.designationId));
  const jobType = String(value("jobType", existing?.jobType ?? "")).toUpperCase() as JobType;
  const status = String(value("status", existing?.status ?? JobStatus.DRAFT)).toUpperCase() as JobStatus;
  const salaryMinValue = value("salaryMin", existing ? (existing.salaryMin === null ? null : Number(existing.salaryMin)) : null);
  const salaryMaxValue = value("salaryMax", existing ? (existing.salaryMax === null ? null : Number(existing.salaryMax)) : null);
  const salaryMin = salaryMinValue === null || salaryMinValue === "" ? null : Number(salaryMinValue);
  const salaryMax = salaryMaxValue === null || salaryMaxValue === "" ? null : Number(salaryMaxValue);
  const deadline = parseDateOnly(value("deadline", existing?.deadline), "Application deadline");

  if (title.length < 2 || title.length > 120) {
    throw new RecruitmentServiceError("Job title must be between 2 and 120 characters.", 400);
  }
  if (!description || description.length > 20000) {
    throw new RecruitmentServiceError("Job description is required and must be 20,000 characters or fewer.", 400);
  }
  if (!location || location.length > 120) {
    throw new RecruitmentServiceError("Job location is required and must be 120 characters or fewer.", 400);
  }
  if (!jobTypes.includes(jobType)) throw new RecruitmentServiceError("Invalid job type.", 400);
  if (!jobStatuses.includes(status)) throw new RecruitmentServiceError("Invalid job status.", 400);
  if (!departmentId || !designationId) {
    throw new RecruitmentServiceError("Department and designation are required.", 400);
  }
  if (
    (salaryMin !== null && (!Number.isFinite(salaryMin) || salaryMin < 0)) ||
    (salaryMax !== null && (!Number.isFinite(salaryMax) || salaryMax < 0)) ||
    (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax)
  ) {
    throw new RecruitmentServiceError("Salary range must contain non-negative values with minimum not exceeding maximum.", 400);
  }
  if (status === JobStatus.PUBLISHED && deadline && deadline.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10)) {
    throw new RecruitmentServiceError("A published job cannot have a deadline in the past.", 400);
  }
  await ensureJobRelations(departmentId, designationId);

  return {
    title,
    description,
    location,
    jobType,
    salaryMin,
    salaryMax,
    status,
    deadline,
    departmentId,
    designationId,
    createdById: actorId,
    publishedAt: status === JobStatus.PUBLISHED ? existing?.publishedAt ?? new Date() : null,
  };
};

export const listJobs = async (query: Query, publicOnly = false) => {
  const { page, limit, skip } = pageParams(query);
  const search = text(query.search);
  const status = text(query.status).toUpperCase();
  if (status && !jobStatuses.includes(status as JobStatus)) {
    throw new RecruitmentServiceError("Invalid job status filter.", 400);
  }
  const where: Prisma.JobPostingWhereInput = {
    ...(publicOnly
      ? {
          status: JobStatus.PUBLISHED,
          OR: [{ deadline: null }, { deadline: { gte: new Date(new Date().toISOString().slice(0, 10)) } }],
        }
      : {
          ...(status ? { status: status as JobStatus } : {}),
          ...(query.departmentId ? { departmentId: text(query.departmentId) } : {}),
        }),
    ...(search
      ? {
          AND: [{
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { location: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }],
        }
      : {}),
  };
  const [jobs, total] = await prisma.$transaction([
    prisma.jobPosting.findMany({
      where,
      include: publicOnly ? publicJobSummary : jobSummary,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip,
      take: limit,
    }),
    prisma.jobPosting.count({ where }),
  ]);
  return { jobs, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const getJob = async (id: string, publicOnly = false) => {
  const job = await prisma.jobPosting.findFirst({
    where: {
      id,
      ...(publicOnly
        ? {
            status: JobStatus.PUBLISHED,
            OR: [{ deadline: null }, { deadline: { gte: new Date(new Date().toISOString().slice(0, 10)) } }],
          }
        : {}),
    },
    include: publicOnly ? publicJobSummary : jobSummary,
  });
  if (!job) throw new RecruitmentServiceError("Job opening not found.", 404);
  return job;
};

export const createJob = async (actorId: string, body: Query) => {
  const data = await normalizeJob(body, actorId);
  return prisma.jobPosting.create({ data, include: jobSummary });
};

export const updateJob = async (id: string, actorId: string, body: Query) => {
  const existing = await prisma.jobPosting.findUnique({ where: { id } });
  if (!existing) throw new RecruitmentServiceError("Job opening not found.", 404);
  const normalized = await normalizeJob(body, actorId, existing);
  const { createdById: _createdById, ...data } = normalized;
  return prisma.jobPosting.update({ where: { id }, data, include: jobSummary });
};

export const deleteJob = async (id: string) => {
  const existing = await prisma.jobPosting.findUnique({
    where: { id },
    select: { id: true, _count: { select: { applications: true } } },
  });
  if (!existing) throw new RecruitmentServiceError("Job opening not found.", 404);
  if (existing._count.applications > 0) {
    throw new RecruitmentServiceError("A job with applications cannot be deleted. Close it to preserve recruitment history.", 409);
  }
  return prisma.jobPosting.delete({ where: { id } });
};

const normalizeCandidate = (body: Query, existing?: {
  name: string;
  email: string;
  phone: string | null;
  experienceYears: Prisma.Decimal;
  skills: string[];
}) => {
  const name = text(body.name ?? existing?.name);
  const email = text(body.email ?? existing?.email).toLowerCase();
  const phoneValue = body.phone === undefined ? existing?.phone : body.phone;
  const phone = phoneValue === null || phoneValue === undefined || phoneValue === ""
    ? null
    : text(phoneValue);
  if (name.length < 2 || name.length > 100) {
    throw new RecruitmentServiceError("Candidate name must be between 2 and 100 characters.", 400);
  }
  if (!validEmail(email)) throw new RecruitmentServiceError("A valid candidate email is required.", 400);
  if (phone && phone.length > 30) throw new RecruitmentServiceError("Phone number must be 30 characters or fewer.", 400);
  return {
    name,
    email,
    phone,
    experienceYears: parseExperience(body.experienceYears, existing ? Number(existing.experienceYears) : undefined),
    skills: parseSkills(body.skills, existing?.skills),
  };
};

export const listCandidates = async (query: Query) => {
  const { page, limit, skip } = pageParams(query);
  const search = text(query.search);
  const status = text(query.status).toUpperCase();
  const appliedAt = query.fromDate || query.toDate ? dateFilters(query) : undefined;
  if (status && !applicationStatuses.includes(status as ApplicationStatus)) {
    throw new RecruitmentServiceError("Invalid application status filter.", 400);
  }
  const applicationFilter = {
    ...(query.jobId ? { jobId: text(query.jobId) } : {}),
    ...(status ? { status: status as ApplicationStatus } : {}),
    ...(query.departmentId ? { job: { departmentId: text(query.departmentId) } } : {}),
    ...(appliedAt ? { appliedAt } : {}),
  };
  const hasApplicationFilter = Boolean(query.jobId || status || query.departmentId || appliedAt);
  const where: Prisma.CandidateWhereInput = {
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
    ...(hasApplicationFilter ? { applications: { some: applicationFilter } } : {}),
  };
  const [candidates, total] = await prisma.$transaction([
    prisma.candidate.findMany({
      where,
      select: {
        ...candidateSummary,
        createdAt: true,
        updatedAt: true,
        _count: { select: { applications: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.candidate.count({ where }),
  ]);
  return { candidates, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const getCandidate = async (id: string) => {
  const candidate = await prisma.candidate.findUnique({
    where: { id },
    select: {
      ...candidateSummary,
      createdAt: true,
      updatedAt: true,
      applications: {
        include: {
          job: { select: { id: true, title: true } },
          history: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { appliedAt: "desc" },
      },
    },
  });
  if (!candidate) throw new RecruitmentServiceError("Candidate not found.", 404);
  return candidate;
};

export const createCandidate = async (body: Query) => {
  const data = normalizeCandidate(body);
  try {
    return await prisma.candidate.create({
      data,
      select: { ...candidateSummary, createdAt: true, updatedAt: true },
    });
  } catch (error) {
    if (isUniqueConflict(error)) throw new RecruitmentServiceError("A candidate with this email already exists.", 409);
    throw error;
  }
};

export const updateCandidate = async (id: string, body: Query) => {
  const existing = await prisma.candidate.findUnique({ where: { id } });
  if (!existing) throw new RecruitmentServiceError("Candidate not found.", 404);
  const data = normalizeCandidate(body, existing);
  try {
    return await prisma.candidate.update({
      where: { id },
      data,
      select: { ...candidateSummary, createdAt: true, updatedAt: true },
    });
  } catch (error) {
    if (isUniqueConflict(error)) throw new RecruitmentServiceError("A candidate with this email already exists.", 409);
    throw error;
  }
};

export const replaceCandidateResume = async (id: string, file: Express.Multer.File) => {
  const candidate = await prisma.candidate.findUnique({ where: { id } });
  if (!candidate) throw new RecruitmentServiceError("Candidate not found.", 404);
  const uploaded = await uploadPrivateResume(file);
  try {
    const updated = await prisma.candidate.update({
      where: { id },
      data: {
        resumeKey: uploaded.key,
        resumeName: uploaded.name,
        resumeMimeType: uploaded.mimeType,
      },
      select: { id: true, resumeName: true, resumeMimeType: true },
    });
    let cleanupWarning = false;
    if (candidate.resumeKey) {
      try {
        await deletePrivateResume(candidate.resumeKey);
      } catch (error) {
        cleanupWarning = true;
        console.error("Candidate resume replaced but previous file cleanup failed:", error);
      }
    }
    return { candidate: updated, cleanupWarning };
  } catch (error) {
    try {
      await deletePrivateResume(uploaded.key);
    } catch (cleanupError) {
      console.error("Failed to remove a resume upload after candidate update failed:", cleanupError);
    }
    throw error;
  }
};

const makeAccessToken = () => randomBytes(32).toString("base64url");
const hashAccessToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const applyToJob = async (jobId: string, body: Query, file: Express.Multer.File) => {
  const job = await prisma.jobPosting.findFirst({
    where: {
      id: jobId,
      status: JobStatus.PUBLISHED,
      OR: [{ deadline: null }, { deadline: { gte: new Date(new Date().toISOString().slice(0, 10)) } }],
    },
    select: { id: true, title: true },
  });
  if (!job) throw new RecruitmentServiceError("This job is no longer accepting applications.", 404);
  const details = normalizeCandidate(body);
  const previous = await prisma.candidate.findUnique({
    where: { email: details.email },
    select: { id: true, resumeKey: true },
  });
  if (previous) {
    const duplicate = await prisma.jobApplication.findUnique({
      where: { jobId_candidateId: { jobId, candidateId: previous.id } },
      select: { id: true },
    });
    if (duplicate) throw new RecruitmentServiceError("You have already applied for this job.", 409);
  }

  const uploaded = await uploadPrivateResume(file);
  const accessToken = makeAccessToken();
  let application: { id: string; status: ApplicationStatus; appliedAt: Date };
  try {
    application = await prisma.$transaction(async (tx) => {
      const candidate = await tx.candidate.upsert({
        where: { email: details.email },
        create: {
          ...details,
          resumeKey: uploaded.key,
          resumeName: uploaded.name,
          resumeMimeType: uploaded.mimeType,
        },
        update: {
          ...details,
          resumeKey: uploaded.key,
          resumeName: uploaded.name,
          resumeMimeType: uploaded.mimeType,
        },
        select: { id: true },
      });
      const created = await tx.jobApplication.create({
        data: {
          jobId,
          candidateId: candidate.id,
          accessTokenHash: hashAccessToken(accessToken),
          history: { create: { fromStatus: null, toStatus: ApplicationStatus.APPLIED } },
        },
        select: { id: true, status: true, appliedAt: true },
      });
      return created;
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    try {
      await deletePrivateResume(uploaded.key);
    } catch (cleanupError) {
      console.error("Failed to remove a resume after application submission failed:", cleanupError);
    }
    if (isUniqueConflict(error)) {
      throw new RecruitmentServiceError("You have already applied for this job.", 409);
    }
    throw error;
  }

  let cleanupWarning = false;
  if (previous?.resumeKey) {
    try {
      await deletePrivateResume(previous.resumeKey);
    } catch (error) {
      cleanupWarning = true;
      console.error("Application submitted but previous resume cleanup failed:", error);
    }
  }
  return { application, jobTitle: job.title, accessToken, cleanupWarning };
};

export const getPublicApplicationStatus = async (id: string, token: string) => {
  if (!token || token.length > 200) throw new RecruitmentServiceError("A valid application access token is required.", 401);
  const application = await prisma.jobApplication.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      appliedAt: true,
      accessTokenHash: true,
      job: { select: { title: true, location: true } },
      history: {
        select: { fromStatus: true, toStatus: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!application?.accessTokenHash) throw new RecruitmentServiceError("Application not found.", 404);
  const supplied = Buffer.from(hashAccessToken(token));
  const stored = Buffer.from(application.accessTokenHash);
  if (supplied.length !== stored.length || !timingSafeEqual(supplied, stored)) {
    throw new RecruitmentServiceError("Application not found.", 404);
  }
  const { accessTokenHash: _accessTokenHash, ...safeApplication } = application;
  return safeApplication;
};

export const listApplications = async (query: Query) => {
  const { page, limit, skip } = pageParams(query);
  const search = text(query.search);
  const status = text(query.status).toUpperCase();
  if (status && !applicationStatuses.includes(status as ApplicationStatus)) {
    throw new RecruitmentServiceError("Invalid application status filter.", 400);
  }
  const appliedAt = dateFilters(query);
  const where: Prisma.JobApplicationWhereInput = {
    ...(query.jobId ? { jobId: text(query.jobId) } : {}),
    ...(status ? { status: status as ApplicationStatus } : {}),
    ...(Object.keys(appliedAt).length ? { appliedAt } : {}),
    ...(query.departmentId ? { job: { departmentId: text(query.departmentId) } } : {}),
    ...(search ? {
      candidate: {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
        ],
      },
    } : {}),
  };
  const [applications, total] = await prisma.$transaction([
    prisma.jobApplication.findMany({
      where,
      include: applicationInclude,
      orderBy: { appliedAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.jobApplication.count({ where }),
  ]);
  return { applications, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

const transitions: Record<ApplicationStatus, ApplicationStatus[]> = {
  [ApplicationStatus.APPLIED]: [ApplicationStatus.SHORTLISTED, ApplicationStatus.REJECTED],
  [ApplicationStatus.SHORTLISTED]: [ApplicationStatus.INTERVIEW_SCHEDULED, ApplicationStatus.SELECTED, ApplicationStatus.REJECTED],
  [ApplicationStatus.INTERVIEW_SCHEDULED]: [ApplicationStatus.SHORTLISTED, ApplicationStatus.SELECTED, ApplicationStatus.REJECTED],
  [ApplicationStatus.SELECTED]: [ApplicationStatus.REJECTED],
  [ApplicationStatus.REJECTED]: [],
  [ApplicationStatus.HIRED]: [],
};

const updateApplicationStatusInTransaction = async (
  tx: Prisma.TransactionClient,
  applicationId: string,
  toStatus: ApplicationStatus,
  actorId: string | null,
  note?: string | null
) => {
  const application = await tx.jobApplication.findUnique({
    where: { id: applicationId },
    select: { id: true, status: true },
  });
  if (!application) throw new RecruitmentServiceError("Application not found.", 404);
  if (application.status === toStatus) return application;
  if (!transitions[application.status].includes(toStatus)) {
    throw new RecruitmentServiceError(`Cannot move an application from ${application.status} to ${toStatus}.`, 409);
  }
  const updated = await tx.jobApplication.update({
    where: { id: applicationId },
    data: { status: toStatus },
    select: { id: true, status: true },
  });
  await tx.applicationHistory.create({
    data: { applicationId, fromStatus: application.status, toStatus, actorId, note: note || null },
  });
  return updated;
};

export const updateApplicationStatus = async (
  id: string,
  actorId: string,
  statusInput: unknown,
  noteInput?: unknown
) => {
  const status = String(statusInput || "").toUpperCase() as ApplicationStatus;
  if (!applicationStatuses.includes(status) || status === ApplicationStatus.HIRED || status === ApplicationStatus.INTERVIEW_SCHEDULED) {
    throw new RecruitmentServiceError("Use the interview or hire workflow for this application status.", 400);
  }
  const note = noteInput === undefined || noteInput === null ? null : text(noteInput);
  if (note && note.length > 2000) throw new RecruitmentServiceError("Status note must be 2,000 characters or fewer.", 400);
  return prisma.$transaction((tx) => updateApplicationStatusInTransaction(tx, id, status, actorId, note));
};

const interviewInclude = {
  application: {
    include: {
      candidate: { select: candidateSummary },
      job: { select: { id: true, title: true, location: true } },
    },
  },
  interviewer: { select: { id: true, name: true, email: true, role: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.InterviewInclude;

export const listInterviews = async (actor: Actor, query: Query) => {
  const { page, limit, skip } = pageParams(query);
  const search = text(query.search);
  const status = text(query.status).toUpperCase();
  if (status && !interviewStatuses.includes(status as InterviewStatus)) {
    throw new RecruitmentServiceError("Invalid interview status filter.", 400);
  }
  const where: Prisma.InterviewWhereInput = {
    ...(adminRoles.has(actor.role) ? {} : { interviewerId: actor.id }),
    ...(status ? { status: status as InterviewStatus } : {}),
    ...(query.fromDate || query.toDate ? { scheduledAt: dateFilters(query) } : {}),
    ...(search || query.departmentId ? {
      application: {
        ...(query.departmentId ? { job: { departmentId: text(query.departmentId) } } : {}),
        ...(search ? {
          OR: [
            { candidate: { name: { contains: search, mode: "insensitive" } } },
            { job: { title: { contains: search, mode: "insensitive" } } },
          ],
        } : {}),
      },
    } : {}),
  };
  const [interviews, total] = await prisma.$transaction([
    prisma.interview.findMany({
      where,
      include: interviewInclude,
      orderBy: { scheduledAt: "asc" },
      skip,
      take: limit,
    }),
    prisma.interview.count({ where }),
  ]);
  return { interviews, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const listInterviewers = async () =>
  prisma.user.findMany({
    where: { status: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });

export const createInterview = async (
  applicationId: string,
  actorId: string,
  body: Query
) => {
  const interviewerId = text(body.interviewerId);
  const scheduledAt = parseDateTime(body.scheduledAt, "Interview date and time");
  if (!interviewerId) throw new RecruitmentServiceError("An interviewer is required.", 400);
  if (scheduledAt <= new Date()) throw new RecruitmentServiceError("Interview must be scheduled in the future.", 400);
  const interviewer = await prisma.user.findFirst({
    where: { id: interviewerId, status: true },
    select: { id: true },
  });
  if (!interviewer) throw new RecruitmentServiceError("Active interviewer not found.", 400);

  return prisma.$transaction(async (tx) => {
    const application = await tx.jobApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, status: true },
    });
    if (!application) throw new RecruitmentServiceError("Application not found.", 404);
    if (!( [ApplicationStatus.SHORTLISTED, ApplicationStatus.INTERVIEW_SCHEDULED] as ApplicationStatus[]).includes(application.status)) {
      throw new RecruitmentServiceError("Only shortlisted candidates can be scheduled for an interview.", 409);
    }
    const interview = await tx.interview.create({
      data: { applicationId, interviewerId, createdById: actorId, scheduledAt },
      include: interviewInclude,
    });
    await updateApplicationStatusInTransaction(
      tx,
      applicationId,
      ApplicationStatus.INTERVIEW_SCHEDULED,
      actorId
    );
    return interview;
  });
};

export const updateInterview = async (id: string, actor: Actor, body: Query) => {
  const existing = await prisma.interview.findUnique({
    where: { id },
    include: { application: { select: { id: true, status: true } } },
  });
  if (!existing) throw new RecruitmentServiceError("Interview not found.", 404);
  const isAdmin = adminRoles.has(actor.role);
  if (!isAdmin && existing.interviewerId !== actor.id) {
    throw new RecruitmentServiceError("You can only view and submit feedback for interviews assigned to you.", 403);
  }
  if (!isAdmin && (body.status !== undefined || body.scheduledAt !== undefined || body.interviewerId !== undefined)) {
    throw new RecruitmentServiceError("Interviewers may only submit feedback, rating, and a recommendation.", 403);
  }
  const data: Prisma.InterviewUpdateInput = {};
  if (body.feedback !== undefined) {
    if (body.feedback !== null && (typeof body.feedback !== "string" || body.feedback.length > 5000)) {
      throw new RecruitmentServiceError("Interview feedback must be 5,000 characters or fewer.", 400);
    }
    data.feedback = body.feedback === null ? null : text(body.feedback);
  }
  if (body.rating !== undefined) {
    if (body.rating === null || body.rating === "") {
      data.rating = null;
    } else {
      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw new RecruitmentServiceError("Interview rating must be an integer from 1 to 5.", 400);
      }
      data.rating = rating;
    }
  }
  if (body.status !== undefined) {
    const status = String(body.status).toUpperCase() as InterviewStatus;
    if (!interviewStatuses.includes(status)) throw new RecruitmentServiceError("Invalid interview status.", 400);
    data.status = status;
  } else if (!isAdmin && (body.feedback !== undefined || body.rating !== undefined)) {
    data.status = InterviewStatus.COMPLETED;
  }
  if (body.scheduledAt !== undefined) data.scheduledAt = parseDateTime(body.scheduledAt, "Interview date and time");
  if (body.interviewerId !== undefined) {
    const interviewerId = text(body.interviewerId);
    const active = await prisma.user.findFirst({ where: { id: interviewerId, status: true }, select: { id: true } });
    if (!active) throw new RecruitmentServiceError("Active interviewer not found.", 400);
    data.interviewer = { connect: { id: interviewerId } };
  }

  const recommendation = body.recommendation === undefined || body.recommendation === null || body.recommendation === ""
    ? null
    : String(body.recommendation).toUpperCase() as ApplicationStatus;
  if (
    recommendation &&
    !( [ApplicationStatus.SHORTLISTED, ApplicationStatus.SELECTED, ApplicationStatus.REJECTED] as ApplicationStatus[]).includes(recommendation)
  ) {
    throw new RecruitmentServiceError("Recommendation must be Shortlisted, Selected, or Rejected.", 400);
  }
  const note = body.note === undefined ? null : text(body.note);
  if (note && note.length > 2000) throw new RecruitmentServiceError("Status note must be 2,000 characters or fewer.", 400);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.interview.update({ where: { id }, data, include: interviewInclude });
    if (recommendation) {
      await updateApplicationStatusInTransaction(
        tx,
        existing.applicationId,
        recommendation,
        actor.id,
        note || `Interview recommendation: ${recommendation.toLowerCase().replaceAll("_", " ")}.`
      );
    }
    return updated;
  });
};

export const getApplicationResume = async (id: string, actor: Actor) => {
  const application = await prisma.jobApplication.findUnique({
    where: { id },
    select: {
      candidate: { select: { resumeKey: true, resumeName: true, resumeMimeType: true } },
      interviews: { where: { interviewerId: actor.id }, select: { id: true }, take: 1 },
    },
  });
  if (!application) throw new RecruitmentServiceError("Application not found.", 404);
  if (!adminRoles.has(actor.role) && application.interviews.length === 0) {
    throw new RecruitmentServiceError("Resume access is restricted to Admin/HR and assigned interviewers.", 403);
  }
  const { resumeKey, resumeName, resumeMimeType } = application.candidate;
  if (!resumeKey || !resumeName || !resumeMimeType) {
    throw new RecruitmentServiceError("Candidate has not uploaded a resume.", 404);
  }
  const buffer = await downloadPrivateResume(resumeKey, resumeMimeType);
  return { buffer, fileName: resumeName, mimeType: resumeMimeType };
};

export const getCandidateResume = async (id: string) => {
  const candidate = await prisma.candidate.findUnique({
    where: { id },
    select: { resumeKey: true, resumeName: true, resumeMimeType: true },
  });
  if (!candidate) throw new RecruitmentServiceError("Candidate not found.", 404);
  if (!candidate.resumeKey || !candidate.resumeName || !candidate.resumeMimeType) {
    throw new RecruitmentServiceError("Candidate has not uploaded a resume.", 404);
  }
  const buffer = await downloadPrivateResume(candidate.resumeKey, candidate.resumeMimeType);
  return { buffer, fileName: candidate.resumeName, mimeType: candidate.resumeMimeType };
};

export const getRecruitmentDashboard = async (query: Query) => {
  const applicationWhere: Prisma.JobApplicationWhereInput = {
    ...(query.jobId ? { jobId: text(query.jobId) } : {}),
    ...(query.departmentId ? { job: { departmentId: text(query.departmentId) } } : {}),
    ...(query.fromDate || query.toDate ? { appliedAt: dateFilters(query) } : {}),
  };
  const jobWhere: Prisma.JobPostingWhereInput = {
    status: { not: JobStatus.CLOSED },
    ...(query.jobId ? { id: text(query.jobId) } : {}),
    ...(query.departmentId ? { departmentId: text(query.departmentId) } : {}),
  };
  const [totalOpenings, groupedApplications, jobs] = await Promise.all([
    prisma.jobPosting.count({ where: jobWhere }),
    prisma.jobApplication.groupBy({
      by: ["jobId", "status"],
      where: applicationWhere,
      _count: { _all: true },
    }),
    prisma.jobPosting.findMany({
      where: jobWhere,
      select: {
        id: true,
        title: true,
        status: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);
  const counts = new Map<ApplicationStatus, number>();
  const byJobStatus = new Map<string, Map<ApplicationStatus, number>>();
  for (const item of groupedApplications) {
    const count = item._count._all;
    counts.set(item.status, (counts.get(item.status) || 0) + count);
    const current = byJobStatus.get(item.jobId) || new Map<ApplicationStatus, number>();
    current.set(item.status, count);
    byJobStatus.set(item.jobId, current);
  }
  const jobReports = jobs.map((job) => {
    const statuses = byJobStatus.get(job.id) || new Map<ApplicationStatus, number>();
    return {
      ...job,
      applications: [...statuses.values()].reduce((sum, count) => sum + count, 0),
      shortlisted: statuses.get(ApplicationStatus.SHORTLISTED) || 0,
      selected: statuses.get(ApplicationStatus.SELECTED) || 0,
      rejected: statuses.get(ApplicationStatus.REJECTED) || 0,
      hired: statuses.get(ApplicationStatus.HIRED) || 0,
    };
  });
  const totalApplications = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return {
    totalOpenings,
    totalApplications,
    applied: counts.get(ApplicationStatus.APPLIED) || 0,
    shortlisted: counts.get(ApplicationStatus.SHORTLISTED) || 0,
    interviewScheduled: counts.get(ApplicationStatus.INTERVIEW_SCHEDULED) || 0,
    selected: counts.get(ApplicationStatus.SELECTED) || 0,
    rejected: counts.get(ApplicationStatus.REJECTED) || 0,
    hired: counts.get(ApplicationStatus.HIRED) || 0,
    jobs: jobReports,
  };
};

export const convertApplicationToEmployee = async (
  applicationId: string,
  actorId: string,
  joiningDateValue?: unknown,
  managerIdValue?: unknown
) => {
  const joiningDate = parseDateOnly(joiningDateValue, "Joining date") || new Date();
  const managerId = text(managerIdValue) || null;
  if (managerId) {
    const manager = await prisma.user.findFirst({
      where: { id: managerId, role: Role.MANAGER, status: true },
      select: { id: true },
    });
    if (!manager) throw new RecruitmentServiceError("Active reporting manager not found.", 400);
  }

  const conversionTransaction = () => prisma.$transaction(async (tx) => {
    const application = await tx.jobApplication.findUnique({
      where: { id: applicationId },
      include: {
        candidate: { select: { id: true, name: true, email: true, phone: true } },
        job: { select: { departmentId: true, designationId: true, location: true, jobType: true } },
        convertedEmployee: {
          select: {
            id: true,
            name: true,
            email: true,
            loginId: true,
            role: true,
            departmentId: true,
            designationId: true,
          },
        },
      },
    });
    if (!application) throw new RecruitmentServiceError("Application not found.", 404);
    if (application.status === ApplicationStatus.HIRED && application.convertedEmployee) {
      return {
        employee: application.convertedEmployee,
        createdEmployee: false,
        alreadyConverted: true,
        onboardingId: null,
      };
    }
    if (application.status !== ApplicationStatus.SELECTED) {
      throw new RecruitmentServiceError("Only selected candidates can be converted into employees.", 409);
    }

    let employee = await tx.user.findUnique({
      where: { email: application.candidate.email },
      select: { id: true, name: true, email: true, loginId: true, role: true, departmentId: true, designationId: true },
    });
    let createdEmployee = false;
    if (employee && employee.role !== Role.EMPLOYEE && employee.role !== Role.MANAGER) {
      throw new RecruitmentServiceError("This email belongs to an Admin/HR account and cannot be converted into an employee.", 409);
    }
    if (!employee) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const loginId = await generateEmployeeLoginId();
        try {
          employee = await tx.user.create({
            data: {
              name: application.candidate.name,
              email: application.candidate.email,
              loginId,
              password: "",
              role: Role.EMPLOYEE,
              phone: application.candidate.phone,
              departmentId: application.job.departmentId,
              designationId: application.job.designationId,
              joiningDate,
              location: application.job.location,
              employmentType: application.job.jobType,
              employmentStatus: EmploymentStatus.ACTIVE,
              managerId,
              passwordSet: false,
              profileCompleted: false,
              status: true,
            },
            select: { id: true, name: true, email: true, loginId: true, role: true, departmentId: true, designationId: true },
          });
          createdEmployee = true;
          break;
        } catch (error) {
          if (!isUniqueConflict(error) || attempt === 4) throw error;
        }
      }
    }
    if (!employee) throw new RecruitmentServiceError("Could not generate a unique employee ID.", 500);
    if (application.convertedEmployeeId && application.convertedEmployeeId !== employee.id) {
      throw new RecruitmentServiceError("This application has already been converted.", 409);
    }
    const alreadyLinked = await tx.jobApplication.findFirst({
      where: { id: { not: applicationId }, convertedEmployeeId: employee.id },
      select: { id: true },
    });
    if (alreadyLinked) {
      throw new RecruitmentServiceError("This employee is already linked to another recruitment application.", 409);
    }

    let onboardingId: string | null = null;
    if (createdEmployee) {
      const onboarding = await createOnboardingInTransaction(tx, {
        employeeId: employee.id,
        createdById: actorId,
        joiningDate,
      });
      onboardingId = onboarding.id;
    }

    await tx.jobApplication.update({
      where: { id: applicationId },
      data: {
        status: ApplicationStatus.HIRED,
        convertedEmployeeId: employee.id,
        convertedAt: new Date(),
      },
    });
    await tx.applicationHistory.create({
      data: {
        applicationId,
        fromStatus: ApplicationStatus.SELECTED,
        toStatus: ApplicationStatus.HIRED,
        actorId,
        note: createdEmployee ? "Candidate converted to an employee." : "Existing employee account linked to this application.",
      },
    });
    return { employee, createdEmployee, alreadyConverted: false, onboardingId };
  }, { isolationLevel: "Serializable" });
  let result: Awaited<ReturnType<typeof conversionTransaction>>;
  try {
    result = await conversionTransaction();
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new RecruitmentServiceError("An employee account has already been created or linked for this candidate.", 409);
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
      throw new RecruitmentServiceError("A concurrent hire conversion was detected. Refresh the application and retry.", 409);
    }
    throw error;
  }

  if (result.onboardingId) {
    await notifyNewEmployeeOnboarding(result.onboardingId);
  }

  let emailSent: boolean | null = null;
  let leaveBalancesInitialized: boolean | null = null;
  if (result.createdEmployee) {
    emailSent = true;
    try {
      await sendEmployeeLoginIdEmail({
        name: result.employee.name,
        email: result.employee.email,
        loginId: result.employee.loginId,
      });
    } catch (error) {
      emailSent = false;
      console.error("Candidate hired but employee login ID email failed:", error);
    }
    leaveBalancesInitialized = true;
    try {
      await initializeEmployeeLeaveBalances({
        id: result.employee.id,
        departmentId: result.employee.departmentId,
        designationId: result.employee.designationId,
      });
    } catch (error) {
      leaveBalancesInitialized = false;
      console.error("Candidate hired but leave balances could not be initialized:", error);
    }
  }
  return { ...result, emailSent, leaveBalancesInitialized };
};
