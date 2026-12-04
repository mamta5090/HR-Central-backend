import prisma from "../config/prisma.js";

export const generateEmployeeLoginId =
  async (): Promise<string> => {
    const lastEmployee = await prisma.user.findFirst({
      where: {
        role: {
          in: ["EMPLOYEE", "MANAGER"],
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        loginId: true,
      },
    });

    if (!lastEmployee) {
      return "EMP001";
    }

    const match = lastEmployee.loginId.match(
      /^EMP(\d+)$/
    );

    if (!match) {
      return "EMP001";
    }

    const lastNumber = Number(match[1]);

    const nextNumber = lastNumber + 1;

    return `EMP${String(nextNumber).padStart(3, "0")}`;
  };