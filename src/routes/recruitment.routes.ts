import { Router, type RequestHandler } from "express";
import multer from "multer";
import {
  applyToJobController,
  convertApplicationController,
  createCandidateController,
  createInterviewController,
  createJobController,
  deleteJobController,
  getApplicationResumeController,
  getCandidateController,
  getCandidateResumeController,
  getJobController,
  getPublicApplicationStatusController,
  getPublicJobController,
  getRecruitmentDashboardController,
  listApplicationsController,
  listCandidatesController,
  listInterviewsController,
  listInterviewersController,
  listJobsController,
  listPublicJobsController,
  updateApplicationStatusController,
  updateCandidateController,
  updateInterviewController,
  updateJobController,
  uploadCandidateResumeController,
} from "../controllers/recruitment.controller.js";
import { authenticate, authorize } from "../middleware/auth.js";

const resumeTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const uploadResume = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, resumeTypes.has(file.mimetype)),
}).single("resume");

const parseResume: RequestHandler = (req, res, next) => {
  uploadResume(req, res, (error) => {
    if (error) {
      const message = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
        ? "Resume must be 10 MB or smaller."
        : "Could not read the uploaded resume.";
      res.status(400).json({ success: false, message });
      return;
    }
    next();
  });
};

const router = Router();

router.get("/public/jobs", listPublicJobsController);
router.get("/public/jobs/:id", getPublicJobController);
router.post("/public/jobs/:id/applications", parseResume, applyToJobController);
router.get("/public/applications/:id/status", getPublicApplicationStatusController);

router.use(authenticate);

router.get("/dashboard", authorize("ADMIN", "HR"), getRecruitmentDashboardController);

router.get("/jobs", authorize("ADMIN", "HR"), listJobsController);
router.post("/jobs", authorize("ADMIN", "HR"), createJobController);
router.get("/jobs/:id", authorize("ADMIN", "HR"), getJobController);
router.patch("/jobs/:id", authorize("ADMIN", "HR"), updateJobController);
router.delete("/jobs/:id", authorize("ADMIN", "HR"), deleteJobController);

router.get("/candidates", authorize("ADMIN", "HR"), listCandidatesController);
router.post("/candidates", authorize("ADMIN", "HR"), createCandidateController);
router.get("/candidates/:id/resume", authorize("ADMIN", "HR"), getCandidateResumeController);
router.get("/candidates/:id", authorize("ADMIN", "HR"), getCandidateController);
router.patch("/candidates/:id", authorize("ADMIN", "HR"), updateCandidateController);
router.post(
  "/candidates/:id/resume",
  authorize("ADMIN", "HR"),
  parseResume,
  uploadCandidateResumeController
);

router.get("/applications", authorize("ADMIN", "HR"), listApplicationsController);
router.patch(
  "/applications/:id/status",
  authorize("ADMIN", "HR"),
  updateApplicationStatusController
);
router.get("/applications/:id/resume", getApplicationResumeController);
router.post(
  "/applications/:id/interviews",
  authorize("ADMIN", "HR"),
  createInterviewController
);
router.post(
  "/applications/:id/convert",
  authorize("ADMIN", "HR"),
  convertApplicationController
);

router.get(
  "/interviews",
  authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"),
  listInterviewsController
);
router.get("/interviewers", authorize("ADMIN", "HR"), listInterviewersController);
router.patch(
  "/interviews/:id",
  authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"),
  updateInterviewController
);

export default router;
