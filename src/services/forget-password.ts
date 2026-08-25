import crypto from "crypto";
import bcrypt from "bcryptjs";

import prisma from "../config/prisma.js";
import { sendPasswordResetEmail } from "./email.service.js";

/* =========================================================
   CONSTANTS
========================================================= */

const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

const GENERIC_MESSAGE =
  "If the Login ID exists, a password reset link has been sent to the registered email.";

/* =========================================================
   HASH RESET TOKEN
========================================================= */

const hashToken = (token: string): string => {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
};

/* =========================================================
   CASE 1
   LOGIN ID
   ↓
   FIND USER
   ↓
   GET EMAIL
   ↓
   GENERATE TOKEN
   ↓
   SAVE HASHED TOKEN
   ↓
   SEND EMAIL
========================================================= */

export const requestPasswordReset = async (
  loginId: string
): Promise<{
  success: boolean;
  message: string;
}> => {

  const normalizedLoginId = loginId.trim();

  /* ---------------------------------------------
     FIND EMPLOYEE
  --------------------------------------------- */

  const user = await prisma.user.findFirst({
    where: {
      loginId: normalizedLoginId,
      role: "EMPLOYEE",
      status: true,
    },
  });

  /*
    Don't reveal whether the Login ID exists.
  */

  if (!user) {
    return {
      success: true,
      message: GENERIC_MESSAGE,
    };
  }

  /* ---------------------------------------------
     GENERATE RAW TOKEN
  --------------------------------------------- */

  const rawToken = crypto
    .randomBytes(32)
    .toString("hex");

  /* ---------------------------------------------
     HASH TOKEN
  --------------------------------------------- */

  const hashedToken = hashToken(rawToken);

  /* ---------------------------------------------
     EXPIRY
     24 HOURS
  --------------------------------------------- */

  const expiresAt = new Date(
    Date.now() + TOKEN_EXPIRY_MS
  );

  /* ---------------------------------------------
     SAVE HASHED TOKEN
  --------------------------------------------- */

  await prisma.user.update({
    where: {
      id: user.id,
    },

    data: {
      resetPasswordToken: hashedToken,
      resetPasswordExpires: expiresAt,
    },
  });

  /* ---------------------------------------------
     CREATE RESET URL
  --------------------------------------------- */

  const frontendUrl =
    process.env.FRONTEND_URL ||
    //"http://localhost:3000";
    " https://por-keyboards-somehow-adaptive.trycloudflare.com  ",

const resetUrl =
  `${process.env.FRONTEND_URL}/reset-password` +
  `?loginId=${encodeURIComponent(user.loginId)}` +
  `&token=${encodeURIComponent(rawToken)}`;

  console.log(
    "Password reset URL:",
    resetUrl
  );

  /* ---------------------------------------------
     SEND EMAIL
  --------------------------------------------- */

  await sendPasswordResetEmail({
    name: user.name,
    email: user.email,
    resetUrl,
  });

  return {
    success: true,
    message: GENERIC_MESSAGE,
  };
};

/* =========================================================
   CASE 2
   LOGIN ID + TOKEN + NEW PASSWORD
   ↓
   VERIFY TOKEN
   ↓
   VERIFY EXPIRY
   ↓
   HASH PASSWORD
   ↓
   UPDATE PASSWORD
   ↓
   DELETE TOKEN
========================================================= */

export const resetPasswordWithToken = async (
  loginId: string,
  rawToken: string,
  password: string
): Promise<
  | {
      ok: true;
    }
  | {
      ok: false;
      status: number;
      message: string;
    }
> => {

  const normalizedLoginId = loginId.trim();
  const normalizedToken = rawToken.trim();

  /* ---------------------------------------------
     VALIDATE INPUT
  --------------------------------------------- */

  if (!normalizedLoginId) {
    return {
      ok: false,
      status: 400,
      message: "Login ID is required",
    };
  }

  if (!normalizedToken) {
    return {
      ok: false,
      status: 400,
      message: "Reset token is required",
    };
  }

  if (!password) {
    return {
      ok: false,
      status: 400,
      message: "New password is required",
    };
  }

  if (password.length < 8) {
    return {
      ok: false,
      status: 400,
      message:
        "Password must be at least 8 characters long",
    };
  }

  /* ---------------------------------------------
     HASH TOKEN
  --------------------------------------------- */

  const hashedToken =
    hashToken(normalizedToken);

  /* ---------------------------------------------
     FIND USER
     LOGIN ID + HASHED TOKEN
  --------------------------------------------- */

  const user = await prisma.user.findFirst({
    where: {
      loginId: normalizedLoginId,

      resetPasswordToken: hashedToken,

      role: "EMPLOYEE",

      status: true,
    },
  });

  /* ---------------------------------------------
     TOKEN INVALID
  --------------------------------------------- */

  if (!user) {
    return {
      ok: false,
      status: 400,
      message:
        "Password reset link is invalid.",
    };
  }

  /* ---------------------------------------------
     CHECK TOKEN EXPIRY
  --------------------------------------------- */

  if (
    !user.resetPasswordExpires ||
    user.resetPasswordExpires <= new Date()
  ) {

    /*
      Remove expired token
    */

    await prisma.user.update({
      where: {
        id: user.id,
      },

      data: {
        resetPasswordToken: null,
        resetPasswordExpires: null,
      },
    });

    return {
      ok: false,
      status: 400,
      message:
        "Password reset link has expired. Please request a new one.",
    };
  }

  /* ---------------------------------------------
     HASH NEW PASSWORD
  --------------------------------------------- */

  const hashedPassword =
    await bcrypt.hash(password, 10);

  /* ---------------------------------------------
     UPDATE PASSWORD
  --------------------------------------------- */

  await prisma.user.update({
    where: {
      id: user.id,
    },

    data: {
      password: hashedPassword,

      passwordSet: true,

      /*
        Token becomes invalid immediately
      */

      resetPasswordToken: null,
      resetPasswordExpires: null,
    },
  });

  return {
    ok: true,
  };
};