import type { Request, Response } from "express";
import { uploadFileToS3 } from "../services/s3.service.js";

export const uploadDocumentController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const employeeId = req.user?.id;

    if (!employeeId) {
      res
        .status(401)
        .json({ success: false, message: "Authentication required" });
      return;
    }

    if (!req.file) {
      res
        .status(400)
        .json({ success: false, message: "No file uploaded" });
      return;
    }

    const { url, key } = await uploadFileToS3(req.file, "leave-documents");

    res.status(200).json({
      success: true,
      message: "File uploaded successfully",
      data: {
        url,
        key,
        originalName: req.file.originalname,
        size: req.file.size,
        mimeType: req.file.mimetype,
      },
    });
  } catch (error: any) {
    console.error("UPLOAD ERROR:", error);
    res.status(400).json({
      success: false,
      message: error.message || "Failed to upload file",
    });
  }
};
