import { Router } from "express";
import multer from "multer";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  uploadLeaveCalendarPdfController,
  getLeaveCalendarPdfController,
  deleteLeaveCalendarPdfController,
} from "../controllers/leaveCalendarPdf.controller.js";

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

const router = Router();

router.use(authenticate);

// Anyone authenticated can view the calendar PDF
router.get("/", authorize("ADMIN", "EMPLOYEE"), getLeaveCalendarPdfController);

// Only ADMIN can upload, replace, or delete
router.post(
  "/",
  authorize("ADMIN"),
  upload.single("file"),
  uploadLeaveCalendarPdfController
);

router.delete("/:id", authorize("ADMIN"), deleteLeaveCalendarPdfController);

export default router;
