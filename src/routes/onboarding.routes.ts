import { Router, type RequestHandler } from "express";
import multer from "multer";
import {
  addOnboardingTask,
  createOnboardingForEmployee,
  downloadDocument,
  getAssignedOnboardingTasks,
  getDashboard,
  getMyOnboardingWorkflow,
  getOnboardingById,
  getOnboardings,
  reviewDocument,
  updateTask,
  updateWorkflow,
  uploadTaskDocument,
} from "../controllers/onboarding.controller.js";
import { authenticate, authorize } from "../middleware/auth.js";

const documentTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!documentTypes.has(file.mimetype)) {
      callback(new Error("Upload a PDF, DOC, DOCX, JPG or PNG document."));
      return;
    }
    callback(null, true);
  },
}).single("file");

const parseDocument: RequestHandler = (req, res, next) => {
  upload(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    const message = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
      ? "Document must be 10 MB or smaller."
      : error.message || "Could not read the uploaded document.";
    res.status(400).json({ success: false, message });
  });
};

const router = Router();
router.use(authenticate);

router.get("/me", authorize("EMPLOYEE", "MANAGER"), getMyOnboardingWorkflow);
router.get("/tasks/assigned", authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"), getAssignedOnboardingTasks);
router.patch("/tasks/:taskId", authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"), updateTask);
router.post("/tasks/:taskId/documents", authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"), parseDocument, uploadTaskDocument);
router.get("/documents/:documentId/download", authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"), downloadDocument);

router.get("/dashboard", authorize("ADMIN", "HR"), getDashboard);
router.get("/", authorize("ADMIN", "HR"), getOnboardings);
router.post("/employees/:employeeId", authorize("ADMIN", "HR"), createOnboardingForEmployee);
router.get("/:id", authorize("ADMIN", "HR"), getOnboardingById);
router.patch("/:id", authorize("ADMIN", "HR"), updateWorkflow);
router.post("/:id/tasks", authorize("ADMIN", "HR"), addOnboardingTask);
router.patch("/documents/:documentId/review", authorize("ADMIN", "HR"), reviewDocument);

export default router;
