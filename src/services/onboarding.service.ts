import type { Prisma } from "../generated/prisma/client.js";
import {
  EmployeeDocumentStatus,
  OnboardingStatus,
  OnboardingTaskStatus,
  OnboardingTaskTeam,
  Role,
} from "../generated/prisma/enums.js";
import prisma from "../config/prisma.js";
import {
  deletePrivateOnboardingDocument,
  downloadPrivateOnboardingDocument,
  uploadPrivateOnboardingDocument,
} from "./s3.service.js";
import { sendOnboardingEmail } from "./email.service.js";

type Actor = { id: string; role: Role };
type Query = Record<string, unknown>;

export class OnboardingServiceError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
  }
}

const managementRoles = new Set<Role>([Role.ADMIN, Role.HR]);
const taskTeams = new Set(Object.values(OnboardingTaskTeam));
const taskStatuses = new Set(Object.values(OnboardingTaskStatus));
const documentStatuses = new Set(Object.values(EmployeeDocumentStatus));
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

const parseDate = (value: unknown, label: string, required = false): Date | null => {
  if ((value === undefined || value === null || value === "") && !required) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new OnboardingServiceError(`${label} must use YYYY-MM-DD format.`, 400);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || dateOnly(parsed) !== value) {
    throw new OnboardingServiceError(`${label} is invalid.`, 400);
  }
  return parsed;
};

const addDays = (date: Date, count: number) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + count);
  return result;
};

const onboardingTasks = (employeeId: string, createdById: string | null, deadline: Date) => [
  {
    title: "Submit identity proof",
    description: "Upload a government-issued identity document for verification.",
    team: OnboardingTaskTeam.EMPLOYEE,
    requiresDocument: true,
    assignedToId: employeeId,
  },
  {
    title: "Submit address proof",
    description: "Upload a current address proof document.",
    team: OnboardingTaskTeam.EMPLOYEE,
    requiresDocument: true,
    assignedToId: employeeId,
  },
  {
    title: "Verify identity and address documents",
    team: OnboardingTaskTeam.HR,
    assignedToId: createdById,
  },
  {
    title: "Issue offer letter",
    team: OnboardingTaskTeam.HR,
    assignedToId: createdById,
  },
  {
    title: "Issue appointment letter",
    team: OnboardingTaskTeam.HR,
    assignedToId: createdById,
  },
  {
    title: "Submit bank details",
    description: "Provide bank details through the approved HR process.",
    team: OnboardingTaskTeam.EMPLOYEE,
    requiresDocument: true,
    assignedToId: employeeId,
  },
  {
    title: "Review and acknowledge company policies",
    team: OnboardingTaskTeam.EMPLOYEE,
    assignedToId: employeeId,
  },
  {
    title: "Prepare IT equipment",
    team: OnboardingTaskTeam.IT,
    assignedToId: null,
  },
  {
    title: "Set up IT access",
    team: OnboardingTaskTeam.IT,
    assignedToId: null,
  },
  {
    title: "Complete training and orientation",
    team: OnboardingTaskTeam.HR,
    assignedToId: createdById,
  },
].map((task) => ({ ...task, dueAt: deadline, createdById }));

export const createOnboardingInTransaction = async (
  tx: Prisma.TransactionClient,
  input: {
    employeeId: string;
    createdById: string | null;
    joiningDate: Date;
    deadline?: Date;
  }
) => {
  const deadline = input.deadline || addDays(input.joiningDate, 14);
  if (deadline < input.joiningDate) {
    throw new OnboardingServiceError("Onboarding deadline cannot be before the joining date.", 400);
  }
  const onboarding = await tx.employeeOnboarding.create({
    data: {
      employeeId: input.employeeId,
      createdById: input.createdById,
      joiningDate: input.joiningDate,
      deadline,
    },
  });
  const tasks = onboardingTasks(input.employeeId, input.createdById, deadline)
    .map((task) => ({ ...task, onboardingId: onboarding.id }));
  await tx.onboardingTask.createMany({ data: tasks });
  return onboarding;
};

const onboardingInclude = {
  employee: {
    select: {
      id: true,
      name: true,
      email: true,
      loginId: true,
      joiningDate: true,
      department: { select: { id: true, name: true } },
      designation: { select: { id: true, name: true } },
    },
  },
  tasks: {
    include: {
      assignedTo: { select: { id: true, name: true, email: true, role: true } },
      documents: {
        select: {
          id: true,
          name: true,
          mimeType: true,
          size: true,
          reviewStatus: true,
          reviewRemarks: true,
          reviewedAt: true,
          createdAt: true,
          reviewedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" as const },
      },
    },
    orderBy: [{ team: "asc" as const }, { createdAt: "asc" as const }],
  },
} satisfies Prisma.EmployeeOnboardingInclude;

const progress = <T extends { tasks: Array<{ status: OnboardingTaskStatus }> }>(onboarding: T) => {
  const total = onboarding.tasks.length;
  const completed = onboarding.tasks.filter((task) => task.status === OnboardingTaskStatus.COMPLETED).length;
  return { totalTasks: total, completedTasks: completed, progressPercent: total ? Math.round((completed / total) * 100) : 0 };
};

const sendEmailSafely = async (input: { to: string | string[]; subject: string; message: string }) => {
  try {
    await sendOnboardingEmail(input);
  } catch (error) {
    console.error("Could not send onboarding notification:", error);
  }
};

const sendWorkflowNotice = async (
  onboardingId: string,
  subject: string,
  opening: string
) => {
  const onboarding = await prisma.employeeOnboarding.findUnique({
    where: { id: onboardingId },
    include: {
      employee: { select: { name: true, email: true } },
      tasks: { select: { title: true, team: true, assignedTo: { select: { name: true, email: true } } } },
    },
  });
  if (!onboarding) return;
  const taskLines = onboarding.tasks.map((task) =>
    `- ${task.title} (${task.team.toLowerCase()}${task.assignedTo ? `, assigned to ${task.assignedTo.name}` : ""})`
  );
  await sendEmailSafely({
    to: onboarding.employee.email,
    subject,
    message: `${opening}\n\nJoining date: ${dateOnly(onboarding.joiningDate)}\nOnboarding deadline: ${dateOnly(onboarding.deadline)}\n\nTasks:\n${taskLines.join("\n")}\n\nSign in to HRM to review your onboarding tasks.`,
  });
};

export const notifyNewEmployeeOnboarding = async (onboardingId: string) => {
  try {
    await sendWorkflowNotice(
      onboardingId,
      "Your HRM onboarding tasks are ready",
      "Your onboarding workflow has been created."
    );
  } catch (error) {
    console.error(`Could not prepare onboarding notification for workflow ${onboardingId}:`, error);
  }
};

export const createOnboarding = async (
  employeeId: string,
  actorId: string,
  body: Query
) => {
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, role: { in: [Role.EMPLOYEE, Role.MANAGER] }, status: true },
    select: { id: true, joiningDate: true },
  });
  if (!employee) throw new OnboardingServiceError("Active employee not found.", 404);
  const joiningDate = parseDate(body.joiningDate, "Joining date") || employee.joiningDate || new Date();
  const deadline = parseDate(body.deadline, "Onboarding deadline") || addDays(joiningDate, 14);
  const onboarding = await prisma.$transaction((tx) =>
    createOnboardingInTransaction(tx, { employeeId, createdById: actorId, joiningDate, deadline })
  );
  await notifyNewEmployeeOnboarding(onboarding.id);
  return prisma.employeeOnboarding.findUnique({ where: { id: onboarding.id }, include: onboardingInclude });
};

export const listOnboardings = async (query: Query) => {
  const page = Math.max(1, Number.parseInt(String(query.page || "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit || "20"), 10) || 20));
  const search = text(query.search);
  const status = text(query.status).toUpperCase();
  if (status && !Object.values(OnboardingStatus).includes(status as OnboardingStatus)) {
    throw new OnboardingServiceError("Invalid onboarding status filter.", 400);
  }
  const where: Prisma.EmployeeOnboardingWhereInput = {
    ...(status ? { status: status as OnboardingStatus } : {}),
    ...(query.departmentId ? { employee: { departmentId: text(query.departmentId) } } : {}),
    ...(search
      ? {
          employee: {
            ...(query.departmentId ? { departmentId: text(query.departmentId) } : {}),
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { loginId: { contains: search, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };
  const [onboardings, total] = await prisma.$transaction([
    prisma.employeeOnboarding.findMany({
      where,
      include: onboardingInclude,
      orderBy: [{ status: "asc" }, { deadline: "asc" }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.employeeOnboarding.count({ where }),
  ]);
  return {
    onboardings: onboardings.map((item) => ({ ...item, ...progress(item) })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

export const getOnboardingDashboard = async () => {
  const today = new Date(`${dateOnly(new Date())}T00:00:00.000Z`);
  const [total, completed, pendingTasks, overdueTasks, latest] = await Promise.all([
    prisma.employeeOnboarding.count(),
    prisma.employeeOnboarding.count({ where: { status: OnboardingStatus.COMPLETED } }),
    prisma.onboardingTask.count({ where: { status: { not: OnboardingTaskStatus.COMPLETED } } }),
    prisma.onboardingTask.count({
      where: { status: { not: OnboardingTaskStatus.COMPLETED }, dueAt: { lt: today } },
    }),
    prisma.employeeOnboarding.findMany({
      include: onboardingInclude,
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);
  return {
    total,
    completed,
    inProgress: total - completed,
    pendingTasks,
    overdueTasks,
    onboardings: latest.map((item) => ({ ...item, ...progress(item) })),
  };
};

export const getOnboarding = async (id: string) => {
  const onboarding = await prisma.employeeOnboarding.findUnique({
    where: { id },
    include: onboardingInclude,
  });
  if (!onboarding) throw new OnboardingServiceError("Onboarding record not found.", 404);
  return { ...onboarding, ...progress(onboarding) };
};

export const getMyOnboarding = async (employeeId: string) => {
  const onboarding = await prisma.employeeOnboarding.findUnique({
    where: { employeeId },
    include: onboardingInclude,
  });
  return onboarding ? { ...onboarding, ...progress(onboarding) } : null;
};

export const listAssignedTasks = async (actor: Actor) => {
  const tasks = await prisma.onboardingTask.findMany({
    where: { assignedToId: actor.id },
    include: {
      onboarding: {
        select: {
          id: true,
          joiningDate: true,
          deadline: true,
          employee: { select: { id: true, name: true } },
        },
      },
      documents: {
        select: { id: true, name: true, reviewStatus: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }],
  });
  return tasks;
};

const refreshOnboardingStatus = async (tx: Prisma.TransactionClient, onboardingId: string) => {
  const remaining = await tx.onboardingTask.count({
    where: { onboardingId, status: { not: OnboardingTaskStatus.COMPLETED } },
  });
  await tx.employeeOnboarding.update({
    where: { id: onboardingId },
    data: remaining
      ? { status: OnboardingStatus.IN_PROGRESS, completedAt: null }
      : { status: OnboardingStatus.COMPLETED, completedAt: new Date() },
  });
};

export const createOnboardingTask = async (
  onboardingId: string,
  actorId: string,
  body: Query
) => {
  const title = text(body.title);
  const team = text(body.team).toUpperCase();
  if (!title || title.length > 150) throw new OnboardingServiceError("Task title is required and must be 150 characters or fewer.", 400);
  if (!taskTeams.has(team as OnboardingTaskTeam)) throw new OnboardingServiceError("Invalid task team.", 400);
  const onboarding = await prisma.employeeOnboarding.findUnique({
    where: { id: onboardingId },
    select: { id: true, employeeId: true, deadline: true, employee: { select: { email: true, name: true } } },
  });
  if (!onboarding) throw new OnboardingServiceError("Onboarding record not found.", 404);
  const assignedToId = text(body.assignedToId) || (team === OnboardingTaskTeam.EMPLOYEE ? onboarding.employeeId : null);
  if (assignedToId && !(await prisma.user.findFirst({ where: { id: assignedToId, status: true }, select: { id: true } }))) {
    throw new OnboardingServiceError("Active task assignee not found.", 400);
  }
  const dueAt = parseDate(body.dueAt, "Task deadline") || onboarding.deadline;
  const task = await prisma.onboardingTask.create({
    data: {
      onboardingId,
      title,
      description: text(body.description) || null,
      team: team as OnboardingTaskTeam,
      requiresDocument: body.requiresDocument === true,
      assignedToId,
      dueAt,
      createdById: actorId,
    },
    include: { assignedTo: { select: { id: true, name: true, email: true } } },
  });
  if (task.assignedTo && task.assignedTo.id !== actorId) {
    await sendEmailSafely({
      to: task.assignedTo.email,
      subject: "A new onboarding task is assigned to you",
      message: `Hello ${task.assignedTo.name},\n\nYou have been assigned "${task.title}" for ${onboarding.employee.name}. Deadline: ${dateOnly(dueAt)}.`,
    });
  }
  return task;
};

export const updateOnboardingTask = async (
  taskId: string,
  actor: Actor,
  body: Query
) => {
  const existing = await prisma.onboardingTask.findUnique({
    where: { id: taskId },
    include: { onboarding: { select: { id: true, employeeId: true } } },
  });
  if (!existing) throw new OnboardingServiceError("Onboarding task not found.", 404);
  const isManager = managementRoles.has(actor.role);
  if (!isManager && existing.assignedToId !== actor.id) {
    throw new OnboardingServiceError("Only the assigned user can update this onboarding task.", 403);
  }
  if (!isManager && Object.keys(body).some((key) => key !== "status")) {
    throw new OnboardingServiceError("Assigned users may only update task status.", 403);
  }
  const data: Prisma.OnboardingTaskUpdateInput = {};
  if (body.status !== undefined) {
    const status = text(body.status).toUpperCase();
    if (!taskStatuses.has(status as OnboardingTaskStatus)) throw new OnboardingServiceError("Invalid task status.", 400);
    if (status === OnboardingTaskStatus.COMPLETED && existing.requiresDocument) {
      const approved = await prisma.employeeDocument.count({
        where: { onboardingTaskId: taskId, reviewStatus: EmployeeDocumentStatus.APPROVED },
      });
      if (!approved) throw new OnboardingServiceError("This task requires an approved document before completion.", 409);
    }
    data.status = status as OnboardingTaskStatus;
    data.completedAt = status === OnboardingTaskStatus.COMPLETED ? new Date() : null;
  }
  if (isManager) {
    if (body.title !== undefined) {
      const title = text(body.title);
      if (!title || title.length > 150) throw new OnboardingServiceError("Task title is required and must be 150 characters or fewer.", 400);
      data.title = title;
    }
    if (body.description !== undefined) data.description = text(body.description) || null;
    if (body.team !== undefined) {
      const team = text(body.team).toUpperCase();
      if (!taskTeams.has(team as OnboardingTaskTeam)) throw new OnboardingServiceError("Invalid task team.", 400);
      data.team = team as OnboardingTaskTeam;
    }
    if (body.requiresDocument !== undefined) {
      if (typeof body.requiresDocument !== "boolean") throw new OnboardingServiceError("requiresDocument must be a boolean.", 400);
      data.requiresDocument = body.requiresDocument;
    }
    if (body.dueAt !== undefined) data.dueAt = parseDate(body.dueAt, "Task deadline");
    if (body.assignedToId !== undefined) {
      const assignedToId = text(body.assignedToId) || null;
      if (assignedToId && !(await prisma.user.findFirst({ where: { id: assignedToId, status: true }, select: { id: true } }))) {
        throw new OnboardingServiceError("Active task assignee not found.", 400);
      }
      data.assignedTo = assignedToId ? { connect: { id: assignedToId } } : { disconnect: true };
    }
  }
  const [updated] = await prisma.$transaction([
    prisma.onboardingTask.update({
      where: { id: taskId },
      data,
      include: {
        assignedTo: { select: { id: true, name: true, email: true, role: true } },
        documents: { select: { id: true, name: true, reviewStatus: true, createdAt: true } },
      },
    }),
    prisma.employeeOnboarding.update({
      where: { id: existing.onboardingId },
      data: { updatedAt: new Date() },
    }),
  ]);
  await prisma.$transaction((tx) => refreshOnboardingStatus(tx, existing.onboardingId));
  if (updated.assignedTo && updated.assignedTo.id !== actor.id && updated.assignedTo.id !== existing.assignedToId) {
    await sendEmailSafely({
      to: updated.assignedTo.email,
      subject: "An onboarding task is assigned to you",
      message: `You have been assigned "${updated.title}". Please sign in to HRM to review the task.`,
    });
  }
  return updated;
};

export const uploadOnboardingDocument = async (
  taskId: string,
  actor: Actor,
  file: Express.Multer.File | undefined
) => {
  if (!file) throw new OnboardingServiceError("Document file is required.", 400);
  const task = await prisma.onboardingTask.findUnique({
    where: { id: taskId },
    include: { onboarding: { include: { employee: { select: { id: true, name: true } } } } },
  });
  if (!task) throw new OnboardingServiceError("Onboarding task not found.", 404);
  if (task.onboarding.employee.id !== actor.id && !managementRoles.has(actor.role)) {
    throw new OnboardingServiceError("You can only upload documents to your own onboarding.", 403);
  }
  if (!task.requiresDocument) throw new OnboardingServiceError("This task does not accept a document.", 409);
  const stored = await uploadPrivateOnboardingDocument(file);
  try {
    const document = await prisma.employeeDocument.create({
      data: {
        employeeId: task.onboarding.employee.id,
        name: stored.name,
        url: "",
        key: stored.key,
        mimeType: stored.mimeType,
        size: stored.size,
        reviewStatus: EmployeeDocumentStatus.PENDING,
        onboardingTaskId: task.id,
      },
      select: {
        id: true,
        name: true,
        mimeType: true,
        size: true,
        reviewStatus: true,
        createdAt: true,
      },
    });
    await prisma.onboardingTask.update({
      where: { id: task.id },
      data: { status: OnboardingTaskStatus.IN_PROGRESS, completedAt: null },
    });
    await prisma.$transaction((tx) => refreshOnboardingStatus(tx, task.onboardingId));

    const reviewers = await prisma.user.findMany({
      where: { role: { in: [Role.ADMIN, Role.HR] }, status: true },
      select: { email: true },
    });
    await sendEmailSafely({
      to: reviewers.map((reviewer) => reviewer.email),
      subject: "Onboarding document submitted for review",
      message: `${task.onboarding.employee.name} submitted "${document.name}" for "${task.title}". Sign in to HRM to review it.`,
    });
    return document;
  } catch (error) {
    try {
      await deletePrivateOnboardingDocument(stored.key);
    } catch (cleanupError) {
      console.error("Onboarding document record creation failed and private file cleanup failed:", cleanupError);
    }
    throw error;
  }
};

export const reviewOnboardingDocument = async (
  documentId: string,
  actorId: string,
  body: Query
) => {
  const status = text(body.status).toUpperCase();
  if (status !== EmployeeDocumentStatus.APPROVED && status !== EmployeeDocumentStatus.REJECTED) {
    throw new OnboardingServiceError("Document review status must be APPROVED or REJECTED.", 400);
  }
  const remarks = text(body.remarks);
  if (status === EmployeeDocumentStatus.REJECTED && !remarks) {
    throw new OnboardingServiceError("A reason is required when rejecting a document.", 400);
  }
  const document = await prisma.employeeDocument.findFirst({
    where: { id: documentId, onboardingTaskId: { not: null } },
    include: {
      onboardingTask: {
        include: {
          onboarding: {
            include: {
              employee: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
    },
  });
  if (!document || !document.onboardingTask) throw new OnboardingServiceError("Onboarding document not found.", 404);

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.employeeDocument.update({
      where: { id: document.id },
      data: {
        reviewStatus: status as EmployeeDocumentStatus,
        reviewRemarks: remarks || null,
        reviewedAt: new Date(),
        reviewedById: actorId,
      },
      select: {
        id: true,
        name: true,
        reviewStatus: true,
        reviewRemarks: true,
        reviewedAt: true,
      },
    });
    if (status === EmployeeDocumentStatus.APPROVED) {
      await tx.onboardingTask.update({
        where: { id: document.onboardingTaskId! },
        data: { status: OnboardingTaskStatus.COMPLETED, completedAt: new Date() },
      });
    } else {
      const otherApproved = await tx.employeeDocument.count({
        where: {
          onboardingTaskId: document.onboardingTaskId,
          id: { not: document.id },
          reviewStatus: EmployeeDocumentStatus.APPROVED,
        },
      });
      if (!otherApproved) {
        await tx.onboardingTask.update({
          where: { id: document.onboardingTaskId! },
          data: { status: OnboardingTaskStatus.PENDING, completedAt: null },
        });
      }
    }
    await refreshOnboardingStatus(tx, document.onboardingTask.onboardingId);
    return saved;
  });
  await sendEmailSafely({
    to: document.onboardingTask.onboarding.employee.email,
    subject: status === EmployeeDocumentStatus.APPROVED ? "Onboarding document approved" : "Onboarding document needs changes",
    message: status === EmployeeDocumentStatus.APPROVED
      ? `Your document "${document.name}" was approved.`
      : `Your document "${document.name}" was not approved. Please review the feedback and upload a replacement.\n\nReason: ${remarks}`,
  });
  return updated;
};

export const downloadOnboardingDocument = async (documentId: string, actor: Actor) => {
  const document = await prisma.employeeDocument.findFirst({
    where: { id: documentId, onboardingTaskId: { not: null } },
    select: {
      id: true,
      name: true,
      key: true,
      mimeType: true,
      employeeId: true,
      onboardingTask: { select: { assignedToId: true } },
    },
  });
  if (!document) throw new OnboardingServiceError("Onboarding document not found.", 404);
  if (
    !managementRoles.has(actor.role) &&
    actor.id !== document.employeeId &&
    actor.id !== document.onboardingTask?.assignedToId
  ) {
    throw new OnboardingServiceError("You cannot access this onboarding document.", 403);
  }
  const buffer = await downloadPrivateOnboardingDocument(document.key);
  return { buffer, name: document.name, mimeType: document.mimeType };
};

export const updateOnboardingDates = async (onboardingId: string, body: Query) => {
  const current = await prisma.employeeOnboarding.findUnique({
    where: { id: onboardingId },
    select: { joiningDate: true, deadline: true },
  });
  if (!current) throw new OnboardingServiceError("Onboarding record not found.", 404);
  const joiningDate = body.joiningDate === undefined ? current.joiningDate : parseDate(body.joiningDate, "Joining date", true)!;
  const deadline = body.deadline === undefined ? current.deadline : parseDate(body.deadline, "Onboarding deadline", true)!;
  if (deadline < joiningDate) throw new OnboardingServiceError("Onboarding deadline cannot be before the joining date.", 400);
  return prisma.employeeOnboarding.update({
    where: { id: onboardingId },
    data: { joiningDate, deadline },
    include: onboardingInclude,
  });
};

export const notifyOverdueOnboardingTasks = async () => {
  const today = new Date(`${dateOnly(new Date())}T00:00:00.000Z`);
  const overdue = await prisma.onboardingTask.findMany({
    where: {
      status: { not: OnboardingTaskStatus.COMPLETED },
      dueAt: { lt: today },
      overdueNotifiedAt: null,
    },
    include: {
      assignedTo: { select: { email: true } },
      onboarding: { include: { employee: { select: { name: true, email: true } } } },
    },
    take: 100,
  });
  for (const task of overdue) {
    const claim = await prisma.onboardingTask.updateMany({
      where: { id: task.id, overdueNotifiedAt: null, status: { not: OnboardingTaskStatus.COMPLETED } },
      data: { overdueNotifiedAt: new Date() },
    });
    if (!claim.count) continue;
    const recipients = task.assignedTo?.email
      ? [task.assignedTo.email]
      : (await prisma.user.findMany({
          where: { role: { in: [Role.ADMIN, Role.HR] }, status: true },
          select: { email: true },
        })).map((user) => user.email);
    try {
      await sendOnboardingEmail({
        to: recipients,
        subject: "An onboarding task is overdue",
        message: `"${task.title}" for ${task.onboarding.employee.name} was due ${task.dueAt ? dateOnly(task.dueAt) : "earlier"} and is still ${task.status.toLowerCase()}.`,
      });
    } catch (error) {
      await prisma.onboardingTask.updateMany({
        where: { id: task.id, overdueNotifiedAt: { not: null } },
        data: { overdueNotifiedAt: null },
      });
      console.error(`Could not send overdue notification for onboarding task ${task.id}:`, error);
    }
  }
};
