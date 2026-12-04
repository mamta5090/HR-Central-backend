import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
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
const PRIVATE_UPLOADS_DIR = path.resolve(process.cwd(), "private-uploads");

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

export class ResumeFileValidationError extends Error {}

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

const resumeTypes = new Map([
  ["application/pdf", { extension: "pdf", signature: Buffer.from("%PDF-") }],
  ["application/msword", { extension: "doc", signature: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) }],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", {
    extension: "docx",
    signature: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  }],
]);

const privateResumeKeyPattern = /^recruitment-resumes\/[a-f0-9-]+\.(pdf|doc|docx)$/i;

export const uploadPrivateResume = async (
  file: Express.Multer.File
): Promise<{ key: string; name: string; mimeType: string; size: number }> => {
  const type = resumeTypes.get(file.mimetype);
  if (!type || !file.buffer.subarray(0, type.signature.length).equals(type.signature)) {
    throw new ResumeFileValidationError("Resume must be a valid PDF, DOC or DOCX file.");
  }

  const key = `recruitment-resumes/${crypto.randomUUID()}.${type.extension}`;
  if (isS3Configured()) {
    await s3Client.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
      Body: file.buffer,
      ContentType: file.mimetype,
      ContentDisposition: "attachment",
      ServerSideEncryption: "AES256",
    }));
  } else {
    const destination = path.resolve(PRIVATE_UPLOADS_DIR, key);
    if (!destination.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
      throw new Error("Invalid private resume path.");
    }
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    await fs.promises.writeFile(destination, file.buffer, { flag: "wx" });
  }

  const suppliedName = path.basename(file.originalname).replace(/[^\w.-]/g, "_").slice(0, 150);
  return {
    key,
    name: suppliedName || `resume.${type.extension}`,
    mimeType: file.mimetype,
    size: file.size,
  };
};

export const deletePrivateResume = async (key: string): Promise<void> => {
  if (!privateResumeKeyPattern.test(key)) throw new Error("Invalid private resume key.");
  if (isS3Configured()) {
    await s3Client.send(new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
    }));
    return;
  }

  const target = path.resolve(PRIVATE_UPLOADS_DIR, key);
  if (!target.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
    throw new Error("Invalid private resume path.");
  }
  if (fs.existsSync(target)) await fs.promises.unlink(target);
};

export const downloadPrivateResume = async (
  key: string,
  mimeType: string
): Promise<Buffer> => {
  if (!privateResumeKeyPattern.test(key)) throw new Error("Invalid private resume key.");
  if (isS3Configured()) {
    const result = await s3Client.send(new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
    }));
    if (!result.Body) throw new Error("Resume file is unavailable.");
    return Buffer.from(await result.Body.transformToByteArray());
  }

  const target = path.resolve(PRIVATE_UPLOADS_DIR, key);
  if (!target.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
    throw new Error("Invalid private resume path.");
  }
  const buffer = await fs.promises.readFile(target);
  if (!resumeTypes.has(mimeType)) throw new Error("Invalid resume content type.");
  return buffer;
};

const onboardingDocumentTypes = new Map([
  ["application/pdf", { extension: "pdf", signature: Buffer.from("%PDF-") }],
  ["application/msword", { extension: "doc", signature: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) }],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", {
    extension: "docx",
    signature: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  }],
  ["image/jpeg", { extension: "jpg", signature: Buffer.from([0xff, 0xd8, 0xff]) }],
  ["image/png", { extension: "png", signature: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }],
]);

const onboardingDocumentKeyPattern = /^onboarding-documents\/[a-f0-9-]+\.(pdf|doc|docx|jpg|png)$/i;

export class OnboardingDocumentValidationError extends Error {}

export const uploadPrivateOnboardingDocument = async (
  file: Express.Multer.File
): Promise<{ key: string; name: string; mimeType: string; size: number }> => {
  const type = onboardingDocumentTypes.get(file.mimetype);
  if (!type || !file.buffer.subarray(0, type.signature.length).equals(type.signature)) {
    throw new OnboardingDocumentValidationError("Upload a valid PDF, DOC, DOCX, JPG or PNG document.");
  }

  const key = `onboarding-documents/${crypto.randomUUID()}.${type.extension}`;
  if (isS3Configured()) {
    await s3Client.send(new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
      Body: file.buffer,
      ContentType: file.mimetype,
      ContentDisposition: "attachment",
      ServerSideEncryption: "AES256",
    }));
  } else {
    const destination = path.resolve(PRIVATE_UPLOADS_DIR, key);
    if (!destination.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
      throw new Error("Invalid private onboarding document path.");
    }
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    await fs.promises.writeFile(destination, file.buffer, { flag: "wx" });
  }

  const suppliedName = path.basename(file.originalname).replace(/[^\w.-]/g, "_").slice(0, 150);
  return {
    key,
    name: suppliedName || `document.${type.extension}`,
    mimeType: file.mimetype,
    size: file.size,
  };
};

export const deletePrivateOnboardingDocument = async (key: string): Promise<void> => {
  if (!onboardingDocumentKeyPattern.test(key)) throw new Error("Invalid private onboarding document key.");
  if (isS3Configured()) {
    await s3Client.send(new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
    }));
    return;
  }

  const target = path.resolve(PRIVATE_UPLOADS_DIR, key);
  if (!target.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
    throw new Error("Invalid private onboarding document path.");
  }
  if (fs.existsSync(target)) await fs.promises.unlink(target);
};

export const downloadPrivateOnboardingDocument = async (
  key: string
): Promise<Buffer> => {
  if (!onboardingDocumentKeyPattern.test(key)) throw new Error("Invalid private onboarding document key.");
  if (isS3Configured()) {
    const result = await s3Client.send(new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: `${S3_FOLDER}/${key}`,
    }));
    if (!result.Body) throw new Error("Onboarding document is unavailable.");
    return Buffer.from(await result.Body.transformToByteArray());
  }

  const target = path.resolve(PRIVATE_UPLOADS_DIR, key);
  if (!target.startsWith(`${PRIVATE_UPLOADS_DIR}${path.sep}`)) {
    throw new Error("Invalid private onboarding document path.");
  }
  return fs.promises.readFile(target);
};