declare namespace Express {
  interface User {
    id: number;
    name: string;
    email: string;
    role: "ADMIN" | "HR" | "MANAGER" | "EMPLOYEE";
    isActive: boolean;
  }

  interface Request {
    user?: User;
  }
}

