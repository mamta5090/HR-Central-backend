import type { Request, Response } from "express";
import { Role } from "../generated/prisma/enums.js";
import {
  OnboardingServiceError,
  createOnboarding,
  createOnboardingTask,
  downloadOnboardingDocument,
  getMyOnboarding,
  getOnboarding,
  getOnboardingDashboard,
  listAssignedTasks,
  listOnboardings,
  notifyOverdueOnboardingTasks,
  reviewOnboardingDocument,
  updateOnboardingDates,
  updateOnboardingTask,
  uploadOnboardingDocument,
} from "../services/onboarding.service.js";

type Actor = { id: string; role: Role };
const actorFromRequest = (req: Request): Actor => ({
  id: req.user!.id,
  role: req.user!.role as Role,
});
const routeParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] || "" : value || "";

const respondError = (res: Response, error: unknown, action: string) => {
  if (error instanceof OnboardingServiceError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  console.error(`${action} failed:`, error);
  res.status(500).json({ success: false, message: `Could not ${action}.` });
};

export const getDashboard = async (_req: Request, res: Response): Promise<void> => {
  try {
    await notifyOverdueOnboardingTasks();
    const dashboard = await getOnboardingDashboard();
    res.json({ success: true, dashboard });
  } catch (error) {
    respondError(res, error, "load onboarding dashboard");
  }
};

export const getOnboardings = async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await listOnboardings(req.query);
    res.json({ success: true, ...result });
  } catch (error) {
    respondError(res, error, "load onboarding records");
  }
};

export const createOnboardingForEmployee = async (req: Request, res: Response): Promise<void> => {
  try {
    const onboarding = await createOnboarding(routeParam(req.params.employeeId), req.user!.id, req.body);
    res.status(201).json({ success: true, onboarding });
  } catch (error) {
    respondError(res, error, "create onboarding workflow");
  }
};

export const getOnboardingById = async (req: Request, res: Response): Promise<void> => {
  try {
    const onboarding = await getOnboarding(routeParam(req.params.id));
    res.json({ success: true, onboarding });
  } catch (error) {
    respondError(res, error, "load onboarding workflow");
  }
};

export const getMyOnboardingWorkflow = async (req: Request, res: Response): Promise<void> => {
  try {
    const onboarding = await getMyOnboarding(req.user!.id);
    res.json({ success: true, onboarding });
  } catch (error) {
    respondError(res, error, "load your onboarding workflow");
  }
};

export const getAssignedOnboardingTasks = async (req: Request, res: Response): Promise<void> => {
  try {
    const tasks = await listAssignedTasks(actorFromRequest(req));
    res.json({ success: true, tasks });
  } catch (error) {
    respondError(res, error, "load assigned onboarding tasks");
  }
};

export const addOnboardingTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const task = await createOnboardingTask(routeParam(req.params.id), req.user!.id, req.body);
    res.status(201).json({ success: true, task });
  } catch (error) {
    respondError(res, error, "create onboarding task");
  }
};

export const updateTask = async (req: Request, res: Response): Promise<void> => {
  try {
    const task = await updateOnboardingTask(
      routeParam(req.params.taskId),
      actorFromRequest(req),
      req.body
    );
    res.json({ success: true, task });
  } catch (error) {
    respondError(res, error, "update onboarding task");
  }
};

export const updateWorkflow = async (req: Request, res: Response): Promise<void> => {
  try {
    const onboarding = await updateOnboardingDates(routeParam(req.params.id), req.body);
    res.json({ success: true, onboarding });
  } catch (error) {
    respondError(res, error, "update onboarding dates");
  }
};

export const uploadTaskDocument = async (req: Request, res: Response): Promise<void> => {
  try {
    const document = await uploadOnboardingDocument(
      routeParam(req.params.taskId),
      actorFromRequest(req),
      req.file
    );
    res.status(201).json({ success: true, document });
  } catch (error) {
    respondError(res, error, "upload onboarding document");
  }
};

export const reviewDocument = async (req: Request, res: Response): Promise<void> => {
  try {
    const document = await reviewOnboardingDocument(
      routeParam(req.params.documentId),
      req.user!.id,
      req.body
    );
    res.json({ success: true, document });
  } catch (error) {
    respondError(res, error, "review onboarding document");
  }
};

export const downloadDocument = async (req: Request, res: Response): Promise<void> => {
  try {
    const file = await downloadOnboardingDocument(
      routeParam(req.params.documentId),
      actorFromRequest(req)
    );
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${file.name.replace(/["\\\r\n]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(file.buffer);
  } catch (error) {
    respondError(res, error, "download onboarding document");
  }
};
