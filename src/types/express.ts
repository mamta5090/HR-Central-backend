import "express";

declare global {
  namespace Express {
    interface User {
      id: string;
      name: string;
      email: string;
      role: "ADMIN" | "HR" | "MANAGER" | "EMPLOYEE";
      status: boolean;
    }

    interface Request {
      user?: User;
    }
  }
}

export {};
