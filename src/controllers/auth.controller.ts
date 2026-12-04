import type {
  Request,
  Response,
} from "express";

import bcrypt from "bcryptjs";

import jwt, {
  type SignOptions,
} from "jsonwebtoken";

import prisma from "../config/prisma.js";

import config from "../config/index.js";
import { generateToken } from "../utils/jwt.js";

import {
  requestPasswordReset,
  resetPasswordWithToken,
} from "../services/forget-password.js";
import { sendPasswordResetEmail } from "../services/email.service.js";
import { Role } from "../generated/prisma/enums.js";

/* =========================================================
   PUBLIC USER FIELDS
========================================================= */

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  createdAt: true,
};

/* =========================================================
   JWT
========================================================= */

const signToken = (user: {
  id: number;
  email: string;
  role: string;
}): string => {

  const options: SignOptions = {
    expiresIn:
      config.jwt.expiresIn as SignOptions["expiresIn"],
  };

  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
    },
    config.jwt.secret,
    options
  );
};

/* =========================================================
   PUBLIC USER
========================================================= */

const toPublicUser = (user: {
  id: number;
  name: string;
  email: string;
  role: string;
  status: boolean;
  createdAt: Date;
}) => {

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
  };
};

/* =========================================================
   REGISTER
========================================================= */

// export const register = async (
//   req: Request,
//   res: Response
// ): Promise<void> => {

//   try {

//     const {
//       name,
//       email,
//       password,
//       role,
//     } = req.body || {};

//     /* ---------------------------------------------
//        REQUIRED FIELDS
//     --------------------------------------------- */

//     if (!name || !email || !password || !role) {

//       res.status(400).json({
//         success: false,
//         message:
//           "name, email, password and role are required",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        VALID ROLE
//     --------------------------------------------- */

//     const allowedRoles = [
//       "HR",
//       "MANAGER",
//       "EMPLOYEE",
//     ];

//     if (!allowedRoles.includes(role)) {

//       res.status(400).json({
//         success: false,
//         message:
//           "Invalid role. Choose HR, MANAGER or EMPLOYEE",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        NAME VALIDATION
//     --------------------------------------------- */

//     const trimmedName = String(name).trim();

//     if (trimmedName.length < 2) {

//       res.status(400).json({
//         success: false,
//         message:
//           "Name must be at least 2 characters",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        EMAIL
//     --------------------------------------------- */

//     const normalizedEmail = String(email)
//       .trim()
//       .toLowerCase();

//     /* ---------------------------------------------
//        PASSWORD
//     --------------------------------------------- */

//     const plainPassword = String(password);

//     if (plainPassword.length < 8) {

//       res.status(400).json({
//         success: false,
//         message:
//           "Password must be at least 8 characters long",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        CHECK EMAIL
//     --------------------------------------------- */

//     const existingUser =
//       await prisma.user.findUnique({
//         where: {
//           email: normalizedEmail,
//         },
//       });

//     if (existingUser) {

//       res.status(409).json({
//         success: false,
//         message:
//           "Email is already registered",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        HASH PASSWORD
//     --------------------------------------------- */

//     const hashedPassword =
//       await bcrypt.hash(
//         plainPassword,
//         10
//       );

//     /* ---------------------------------------------
//        CREATE USER
//     --------------------------------------------- */

//     const user =
//       await prisma.user.create({

//         data: {
//           name: trimmedName,

//           email: normalizedEmail,

//           password: hashedPassword,

//           role: role,
//         },

//       });

//     /* ---------------------------------------------
//        JWT
//     --------------------------------------------- */

//     const token = signToken(user);

//     /* ---------------------------------------------
//        RESPONSE
//     --------------------------------------------- */

//     res.status(201).json({

//       success: true,

//       message:
//         "Registration successful",

//       user:
//         toPublicUser(user),

//       token,

//     });

//   } catch (error) {

//     console.error(
//       "REGISTER ERROR:",
//       error
//     );

//     res.status(500).json({

//       success: false,

//       message:
//         "Internal server error",

//     });

//   }
// };

// /* =========================================================
//    LOGIN
// ========================================================= */

// export const login = async (
//   req: Request,
//   res: Response
// ): Promise<void> => {

//   try {

//     const {
//       email,
//       password,
//     } = req.body || {};

//     /* ---------------------------------------------
//        REQUIRED
//     --------------------------------------------- */

//     if (!email || !password) {

//       res.status(400).json({
//         success: false,
//         message:
//           "email and password are required",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        NORMALIZE EMAIL
//     --------------------------------------------- */

//     const normalizedEmail =
//       String(email)
//         .trim()
//         .toLowerCase();

//     /* ---------------------------------------------
//        FIND USER
//     --------------------------------------------- */

//     const user =
//       await prisma.user.findUnique({

//         where: {
//           email: normalizedEmail,
//         },

//       });

//     if (!user) {

//       res.status(401).json({
//         success: false,
//         message:
//           "Invalid email or password",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        PASSWORD
//     --------------------------------------------- */

//     const passwordMatch =
//       await bcrypt.compare(
//         String(password),
//         user.password
//       );

//     if (!passwordMatch) {

//       res.status(401).json({
//         success: false,
//         message:
//           "Invalid email or password",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        ACTIVE
//     --------------------------------------------- */

//     if (!user.isActive) {

//       res.status(403).json({
//         success: false,
//         message:
//           "Account is deactivated",
//       });

//       return;
//     }

//     /* ---------------------------------------------
//        TOKEN
//     --------------------------------------------- */

//     const token =
//       signToken(user);

//     /* ---------------------------------------------
//        RESPONSE
//     --------------------------------------------- */

//     res.status(200).json({

//       success: true,

//       message:
//         "Login successful",

//       user:
//         toPublicUser(user),

//       token,

//     });

//   } catch (error) {

//     console.error(
//       "LOGIN ERROR:",
//       error
//     );

//     res.status(500).json({

//       success: false,

//       message:
//         "Internal server error",

//     });

//   }
// };

/* =========================================================
   GET ME
========================================================= */
export const login = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { email, password } = req.body;

    // =========================
    // Validation
    // =========================
    if (!email || !password) {
      res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();

    // =========================
    // Find User
    // =========================
    const user = await prisma.user.findUnique({
      where: {
        email: normalizedEmail,
      },
    });

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
      return;
    }

    // =========================
    // Check Account Status
    // =========================
    if (!user.status) {
      res.status(403).json({
        success: false,
        message: "Your account is inactive",
      });
      return;
    }

    // =========================
    // Check if password is set
    // =========================
    if (!user.password) {
      res.status(401).json({
        success: false,
        message: "Your account does not have a password set. Please use the first-time login flow to set your password.",
      });
      return;
    }

    // =========================
    // Check Password
    // =========================
    const passwordMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatch) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
      return;
    }

    // =========================
    // Validate Role
    // =========================
    if (!["ADMIN", "HR", "MANAGER", "EMPLOYEE"].includes(user.role)) {
      res.status(403).json({
        success: false,
        message: "Invalid user role",
      });
      return;
    }

    // =========================
    // Generate JWT
    // =========================
    const token = generateToken(
      user.id,
      user.role
    );

    // =========================
    // Login Response
    // =========================
    res.status(200).json({
      success: true,
      message: "Login successful",

      token,

      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        loginId: user.loginId,
        role: user.role,
        profileCompleted: user.profileCompleted,
        passwordSet: user.passwordSet,
      },
    });

  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};
export const getMe = async (
  req: Request,
  res: Response
): Promise<void> => {

  try {

    const user =
      await prisma.user.findUnique({

        where: {
          id: req.user!.id,
        },

        select: PUBLIC_FIELDS,

      });

    if (!user) {

      res.status(404).json({
        success: false,
        message: "User not found",
      });

      return;
    }

    res.status(200).json({

      success: true,

      user,

    });

  } catch (error) {

    console.error(
      "GET ME ERROR:",
      error
    );

    res.status(500).json({

      success: false,

      message:
        "Internal server error",

    });

  }
};

export const getUsers = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { role } = req.query;
    const roleValue = typeof role === "string" ? role.toUpperCase() : undefined;
    if (role !== undefined && (!roleValue || !Object.values(Role).includes(roleValue as Role))) {
      res.status(400).json({ success: false, message: "Invalid role filter" });
      return;
    }

    const users = await prisma.user.findMany({
      where: roleValue
        ? {
            role: roleValue as Role,
          }
        : undefined,

      select: PUBLIC_FIELDS,

      orderBy: {
        createdAt: "desc",
      },
    });

    res.status(200).json({
      success: true,
      users,
    });
  } catch (error) {
    console.error("GET USERS ERROR:", error);

    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

/* =========================================================
   FORGOT PASSWORD (Enter Login ID → Email reset link)
======================================================== */

// export const forgetPassword = async (
//   req: Request,
//   res: Response
// ): Promise<void> => {
//   try {
//     const { loginId } = req.body || {};

//     if (!loginId?.trim()) {
//       res.status(400).json({
//         success: false,
//         message: "Login ID is required",
//       });
//       return;
//     }

//     const result = await requestPasswordReset(loginId);

//     res.status(200).json({
//       success: result.success,
//       message: result.message,
//     });
//   } catch (error) {
//     console.error("Forget password error:", error);

//     res.status(500).json({
//       success: false,
//       message: "Something went wrong while sending the reset link",
//     });
//   }
// };

/* =========================================================
   RESET PASSWORD (Token from email + New password)
======================================================== */


// const TOKEN_EXPIRY_MS =
//   24 * 60 * 60 * 1000;

// const GENERIC_MESSAGE =
//   "If the Login ID exists, a password reset link has been sent to the registered email.";

// const hashToken = (rawToken: string): string =>
//   crypto
//     .createHash("sha256")
//     .update(rawToken)
//     .digest("hex");

/* =========================================================
   REQUEST PASSWORD RESET
========================================================= */

// export const requestPasswordReset = async (
//   loginId: string
// ): Promise<{
//   success: boolean;
//   message: string;
// }> => {

//   const user = await prisma.user.findFirst({
//     where: {
//       loginId: loginId.trim(),
//       role: "EMPLOYEE",
//     },
//   });

//   /*
//    Don't reveal whether the employee exists
//   */

//   if (!user) {
//     return {
//       success: true,
//       message: GENERIC_MESSAGE,
//     };
//   }

//   /*
//    Generate raw token
//   */

//   const rawToken =
//     crypto.randomBytes(32).toString("hex");

//   /*
//    Hash token before saving in DB
//   */

//   const hashedToken =
//     hashToken(rawToken);

//   /*
//    Token expires after 24 hours
//   */

//   const expiresAt = new Date(
//     Date.now() + TOKEN_EXPIRY_MS
//   );

//   /*
//    Save token
//   */

//   await prisma.user.update({
//     where: {
//       id: user.id,
//     },

//     data: {
//       resetPasswordToken: hashedToken,
//       resetPasswordExpires: expiresAt,
//     },
//   });

//   /*
//    Create reset URL
//   */

//   const resetUrl =
//     `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}`;

//   console.log(
//     "Password reset URL:",
//     resetUrl
//   );

//   /*
//    Send email
//   */

//   await sendPasswordResetEmail({
//     name: user.name,
//     email: user.email,
//     resetUrl,
//   });

//   return {
//     success: true,
//     message: GENERIC_MESSAGE,
//   };
// };


// export const resetPassword = async (
//   req: Request,
//   res: Response
// ): Promise<void> => {
//   try {
//     const {
//       token,
//       password,
//     } = req.body;

//     if (!token) {
//       res.status(400).json({
//         success: false,
//         message: "Reset token is required",
//       });
//       return;
//     }

//     if (!password) {
//       res.status(400).json({
//         success: false,
//         message: "Password is required",
//       });
//       return;
//     }

//     if (password.length < 8) {
//       res.status(400).json({
//         success: false,
//         message:
//           "Password must be at least 8 characters",
//       });
//       return;
//     }

//     const result =
//       await resetPasswordWithToken(
//         token,
//         password
//       );

//     if (!result.ok) {
//       res.status(result.status).json({
//         success: false,
//         message: result.message,
//       });
//       return;
//     }

//     res.status(200).json({
//       success: true,
//       message:
//         "Password reset successfully. You can now login with your new password.",
//     });

//   } catch (error) {

//     console.error(
//       "Reset password controller error:",
//       error
//     );

//     res.status(500).json({
//       success: false,
//       message:
//         "Unable to reset password",
//     });
//   }
// };

export const passwordController = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {

    const {
      caseType,
      loginId,
      token,
      password,
    } = req.body || {};

    // ============================================
    // CASE TYPE
    // ============================================

    if (caseType !== 1 && caseType !== 2) {
      res.status(400).json({
        success: false,
        message: "Invalid caseType",
      });

      return;
    }

    // ============================================
    // CASE 1
    // FORGOT PASSWORD
    // ============================================

    if (caseType === 1) {

      if (!loginId || !String(loginId).trim()) {
        res.status(400).json({
          success: false,
          message: "Login ID is required",
        });

        return;
      }

      const result =
        await requestPasswordReset(
          String(loginId).trim()
        );

      res.status(200).json({
        success: result.success,
        message: result.message,
      });

      return;
    }

    // ============================================
    // CASE 2
    // RESET PASSWORD
    // ============================================

    if (caseType === 2) {

      // Login ID
      if (!loginId || !String(loginId).trim()) {
        res.status(400).json({
          success: false,
          message: "Login ID is required",
        });

        return;
      }

      // Token
      if (!token || !String(token).trim()) {
        res.status(400).json({
          success: false,
          message: "Reset token is required",
        });

        return;
      }

      // Password
      if (!password) {
        res.status(400).json({
          success: false,
          message: "New password is required",
        });

        return;
      }

      // Password length
      if (String(password).length < 8) {
        res.status(400).json({
          success: false,
          message:
            "Password must be at least 8 characters",
        });

        return;
      }

      // ==========================================
      // SERVICE
      // ==========================================

      const result =
        await resetPasswordWithToken(
          String(loginId).trim(),
          String(token).trim(),
          String(password)
        );

      // ==========================================
      // SERVICE ERROR
      // ==========================================

      if (!result.ok) {

        res.status(result.status).json({
          success: false,
          message: result.message,
        });

        return;
      }

      // ==========================================
      // SUCCESS
      // ==========================================

      res.status(200).json({
        success: true,
        message:
          "Password updated successfully. You can now login.",
      });

      return;
    }

  } catch (error) {

    console.error(
      "PASSWORD CONTROLLER ERROR:",
      error
    );

    res.status(500).json({
      success: false,
      message:
        "Something went wrong. Please try again.",
    });
  }
};