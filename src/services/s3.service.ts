import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REGION = process.env.AWS_REGION || "ap-south-1";
const s3Client = new S3Client({
  region: REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
  },
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME || "";
const S3_FOLDER = process.env.S3_FOLDER || "hrm";

// Local storage fallback directory
const UPLOADS_DIR = path.resolve(process.cwd(), "uploads");

/** Check if S3 is configured */
const isS3Configured = (): boolean => {
  return !!(
    BUCKET_NAME &&
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY
  );
};

/** Ensure the uploads directory exists */
const ensureUploadsDir = (folder: string): string => {
  const dir = path.join(UPLOADS_DIR, folder);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "image/png",
  "image/jpeg",
];

export const uploadFileToS3 = async (
  file: Express.Multer.File,
  folder: string = "leave-documents"
): Promise<{ url: string; key: string }> => {
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    throw new Error(
      `File type ${file.mimetype} is not allowed. Allowed types: PDF, DOC, DOCX, XLS, XLSX, TXT, PNG, JPG`
    );
  }

  const fileExtension = file.originalname.split(".").pop() || "bin";
  const uniqueId = crypto.randomUUID();
  const fileName = `${uniqueId}.${fileExtension}`;

  // Use local storage if S3 is not configured
  if (!isS3Configured()) {
    const dir = ensureUploadsDir(folder);
    const filePath = path.join(dir, fileName);
    fs.writeFileSync(filePath, file.buffer);

    // Return a relative URL that the backend will serve as static files
    const url = `/uploads/${folder}/${fileName}`;
    const key = `${folder}/${fileName}`;
    return { url, key };
  }

  // S3 storage
  const key = `${S3_FOLDER}/${folder}/${fileName}`;

  const command = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
    Body: file.buffer,
    ContentType: file.mimetype,
    ContentDisposition: `attachment; filename="${file.originalname}"`,
  });

  await s3Client.send(command);

  const url = `https://${BUCKET_NAME}.s3.${REGION}.amazonaws.com/${key}`;

  return { url, key };
};export const deleteFileFromS3 = async (key: string): Promise<void> => {
  // Local storage: delete the file directly
  if (!isS3Configured()) {
    const filePath = path.join(UPLOADS_DIR, key);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return;
  }

  // S3 storage
  const command = new DeleteObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });

  await s3Client.send(command);
};export const getPresignedUrl = async (
  key: string,
  expiresIn: number = 3600
): Promise<string> => {
  // Local storage: return the direct URL
  if (!isS3Configured()) {
    return `/uploads/${key}`;
  }

  // S3 storage
  const command = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
  });

  return getSignedUrl(s3Client, command, { expiresIn });
};