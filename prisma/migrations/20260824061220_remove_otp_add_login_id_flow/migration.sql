/*
  Warnings:

  - You are about to drop the column `otp` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `otpExpiresAt` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `otpVerified` on the `User` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "User" DROP COLUMN "otp",
DROP COLUMN "otpExpiresAt",
DROP COLUMN "otpVerified",
ADD COLUMN     "loginIdCode" TEXT,
ADD COLUMN     "loginIdExpiresAt" TIMESTAMP(3),
ADD COLUMN     "loginIdVerified" BOOLEAN NOT NULL DEFAULT false;
