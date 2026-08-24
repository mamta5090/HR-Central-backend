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

/* =========================================================
   PUBLIC USER FIELDS
========================================================= */

const PUBLIC_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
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
  isActive: boolean;
  createdAt: Date;
}) => {

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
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
    if (user.role !== "ADMIN" && user.role !== "EMPLOYEE") {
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
        role: user.role,
        profileCompleted: user.profileCompleted,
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

    const users = await prisma.user.findMany({
      where: role
        ? {
            role: String(role),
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


export const forgetPassword = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { email, password } = req.body;

    // =========================
    // VALIDATION
    // =========================

    if (!email || !password) {
      res.status(400).json({
        success: false,
        message: "Email and new password are required",
      });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters",
      });
      return;
    }

    // =========================
    // FIND USER
    // =========================

    const user = await prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
    });

    if (!user) {
      res.status(404).json({
        success: false,
        message: "No account found with this email",
      });
      return;
    }

    // =========================
    // CHECK ROLE
    // =========================

    if (user.role !== "EMPLOYEE") {
      res.status(403).json({
        success: false,
        message: "Password reset is only available for employees",
      });
      return;
    }

    // =========================
    // HASH PASSWORD
    // =========================

    const hashedPassword = await bcrypt.hash(password, 10);

    // =========================
    // UPDATE PASSWORD
    // =========================

    const updatedUser = await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        password: hashedPassword,
        passwordSet: true,
      },
    });

    // =========================
    // RESPONSE
    // =========================

    res.status(200).json({
      success: true,
      message: "Password reset successfully",
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
        passwordSet: updatedUser.passwordSet,
      },
    });
  } catch (error) {
    console.error("Forget password error:", error);

    res.status(500).json({
      success: false,
      message: "Something went wrong while resetting password",
    });
  }
};