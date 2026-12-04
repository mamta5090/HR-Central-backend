import type { Request, Response } from "express";
import { Role } from "../generated/prisma/enums.js";
import {
  RecruitmentServiceError,
  applyToJob,
  convertApplicationToEmployee,
  createCandidate,
  createInterview,
  createJob,
  deleteJob,
  getApplicationResume,
  getCandidate,
  getCandidateResume,
  getJob,
  getPublicApplicationStatus,
  getRecruitmentDashboard,
  listApplications,
  listCandidates,
  listInterviews,
  listInterviewers,
  listJobs,
  replaceCandidateResume,
  updateApplicationStatus,
  updateCandidate,
  updateInterview,
  updateJob,
} from "../services/recruitment.service.js";
import { ResumeFileValidationError } from "../services/s3.service.js";

const requestId = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] || "" : value || "";

const actor = (req: Request) => ({
  id: req.user!.id,
  role: req.user!.role as Role,
});

const reportError = (res: Response, error: unknown, operation: string) => {
  if (error instanceof RecruitmentServiceError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }
  if (error instanceof ResumeFileValidationError) {
    res.status(400).json({ success: false, message: error.message });
    return;
  }
  console.error(`${operation} failed:`, error);
  res.status(500).json({ success: false, message: `Failed to ${operation}.` });
};

const respond = async (
  req: Request,
  res: Response,
  operation: string,
  action: () => Promise<unknown>,
  statusCode = 200
) => {
  try {
    const data = await action();
    res.status(statusCode).json({ success: true, data });
  } catch (error) {
    reportError(res, error, operation);
  }
};

export const listJobsController = (req: Request, res: Response) =>
  respond(req, res, "load job openings", () => listJobs(req.query, false));

export const listPublicJobsController = (req: Request, res: Response) =>
  respond(req, res, "load published job openings", () => listJobs(req.query, true));

export const getJobController = (req: Request, res: Response) =>
  respond(req, res, "load job opening", () => getJob(requestId(req.params.id)));

export const getPublicJobController = (req: Request, res: Response) =>
  respond(req, res, "load job opening", () => getJob(requestId(req.params.id), true));

export const createJobController = (req: Request, res: Response) =>
  respond(req, res, "create job opening", () => createJob(req.user!.id, req.body), 201);

export const updateJobController = (req: Request, res: Response) =>
  respond(req, res, "update job opening", () =>
    updateJob(requestId(req.params.id), req.user!.id, req.body)
  );

export const deleteJobController = (req: Request, res: Response) =>
  respond(req, res, "delete job opening", () => deleteJob(requestId(req.params.id)));

export const getRecruitmentDashboardController = (req: Request, res: Response) =>
  respond(req, res, "load recruitment dashboard", () => getRecruitmentDashboard(req.query));

export const listCandidatesController = (req: Request, res: Response) =>
  respond(req, res, "load candidates", () => listCandidates(req.query));

export const getCandidateController = (req: Request, res: Response) =>
  respond(req, res, "load candidate", () => getCandidate(requestId(req.params.id)));

export const createCandidateController = (req: Request, res: Response) =>
  respond(req, res, "create candidate", () => createCandidate(req.body), 201);

export const updateCandidateController = (req: Request, res: Response) =>
  respond(req, res, "update candidate", () =>
    updateCandidate(requestId(req.params.id), req.body)
  );

export const uploadCandidateResumeController = (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "Upload a PDF, DOC or DOCX resume." });
    return;
  }
  return respond(req, res, "upload candidate resume", async () => {
    const result = await replaceCandidateResume(requestId(req.params.id), req.file!);
    return {
      ...result.candidate,
      ...(result.cleanupWarning ? { warning: "The previous private resume could not be removed." } : {}),
    };
  });
};

export const getCandidateResumeController = async (req: Request, res: Response) => {
  try {
    const file = await getCandidateResume(requestId(req.params.id));
    const safeName = file.fileName.replace(/[^\w.-]/g, "_");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", file.buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(file.buffer);
  } catch (error) {
    reportError(res, error, "download candidate resume");
  }
};

export const applyToJobController = (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: "Upload a PDF, DOC or DOCX resume." });
    return;
  }
  return respond(req, res, "submit job application", async () => {
    const result = await applyToJob(requestId(req.params.id), req.body, req.file!);
    return {
      applicationId: result.application.id,
      status: result.application.status,
      appliedAt: result.application.appliedAt,
      jobTitle: result.jobTitle,
      accessToken: result.accessToken,
      ...(result.cleanupWarning ? { warning: "The previous private resume could not be removed." } : {}),
    };
  }, 201);
};

export const getPublicApplicationStatusController = async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  return respond(req, res, "load application status", () =>
    getPublicApplicationStatus(
      requestId(req.params.id),
      req.get("x-application-access-token") || ""
    )
  );
};

export const listApplicationsController = (req: Request, res: Response) =>
  respond(req, res, "load applications", () => listApplications(req.query));

export const updateApplicationStatusController = (req: Request, res: Response) =>
  respond(req, res, "update application status", () =>
    updateApplicationStatus(
      requestId(req.params.id),
      req.user!.id,
      req.body?.status,
      req.body?.note
    )
  );

export const getApplicationResumeController = async (req: Request, res: Response) => {
  try {
    const file = await getApplicationResume(requestId(req.params.id), actor(req));
    const safeName = file.fileName.replace(/[^\w.-]/g, "_");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", file.buffer.length);
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(file.buffer);
  } catch (error) {
    reportError(res, error, "download candidate resume");
  }
};

export const listInterviewsController = (req: Request, res: Response) =>
  respond(req, res, "load interviews", () => listInterviews(actor(req), req.query));

export const listInterviewersController = (req: Request, res: Response) =>
  respond(req, res, "load interviewers", listInterviewers);

export const createInterviewController = (req: Request, res: Response) =>
  respond(req, res, "schedule interview", () =>
    createInterview(requestId(req.params.id), req.user!.id, req.body)
  , 201);

export const updateInterviewController = (req: Request, res: Response) =>
  respond(req, res, "update interview", () =>
    updateInterview(requestId(req.params.id), actor(req), req.body)
  );

export const convertApplicationController = (req: Request, res: Response) =>
  respond(req, res, "convert candidate to employee", () =>
    convertApplicationToEmployee(
      requestId(req.params.id),
      req.user!.id,
      req.body?.joiningDate,
      req.body?.managerId
    )
  );
