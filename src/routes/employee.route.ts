import { Router } from "express";
import multer from "multer";
import {
  createEmployee,
  deleteEmployee,
  deleteEmployeeDocument,
  getEmployee,
  getMyEmployeeProfile,
  listEmployees,
  updateEmployee,
  updateMyEmployeeProfile,
  uploadEmployeeDocument,
  uploadEmployeeProfilePicture,
} from "../controllers/employee.controller.js";
import { authenticate, authorize } from "../middleware/auth.js";

const allowedTypes = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "image/png",
  "image/jpeg",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (allowedTypes.has(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error("Unsupported file type. Use PDF, DOC, DOCX, XLS, XLSX, TXT, PNG or JPG."));
  },
});

const router = Router();

router.use(authenticate);

router.get(
  "/",
  authorize("ADMIN", "HR", "MANAGER"),
  listEmployees
);
router.get(
  "/me",
  authorize("EMPLOYEE", "MANAGER"),
  getMyEmployeeProfile
);
router.put(
  "/me",
  authorize("EMPLOYEE", "MANAGER"),
  updateMyEmployeeProfile
);
router.delete(
  "/documents/:documentId",
  authorize("ADMIN", "HR", "EMPLOYEE", "MANAGER"),
  deleteEmployeeDocument
);
router.post(
  "/",
  authorize("ADMIN", "HR"),
  createEmployee
);
router.get(
  "/:id",
  authorize("ADMIN", "HR", "MANAGER", "EMPLOYEE"),
  getEmployee
);
router.put(
  "/:id",
  authorize("ADMIN", "HR"),
  updateEmployee
);
router.delete(
  "/:id",
  authorize("ADMIN", "HR"),
  deleteEmployee
);
router.post(
  "/:id/profile-picture",
  authorize("ADMIN", "HR", "EMPLOYEE", "MANAGER"),
  upload.single("file"),
  uploadEmployeeProfilePicture
);
router.post(
  "/:id/documents",
  authorize("ADMIN", "HR", "EMPLOYEE", "MANAGER"),
  upload.single("file"),
  uploadEmployeeDocument
);

export default router;
