import { Router } from "express";
import multer from "multer";
import { authenticate, authorize } from "../middleware/auth.js";
import { uploadDocumentController } from "../controllers/upload.controller.js";

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
      "image/png",
      "image/jpeg",
    ];

    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `File type ${file.mimetype} is not allowed. Allowed: PDF, DOC, DOCX, XLS, XLSX, TXT, PNG, JPG`
        )
      );
    }
  },
});

const router = Router();

router.use(authenticate);

router.post(
  "/upload",
  authorize("EMPLOYEE", "MANAGER", "ADMIN", "HR"),
  upload.single("file"),
  uploadDocumentController
);

export default router;
