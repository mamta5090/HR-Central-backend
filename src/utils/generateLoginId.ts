import prisma from "../config/prisma.js";

export const generateEmployeeLoginId =
  async (): Promise<string> => {
    const employees = await prisma.user.findMany({
      where: {
        role: {
          in: ["EMPLOYEE", "MANAGER"],
        },
      },
      select: {
        loginId: true,
      },
    });

    let highestId = 0;
    for (const employee of employees) {
      const match = employee.loginId.match(/^EMP(\d+)$/);
      if (!match) continue;

      const value = Number(match[1]);
      if (Number.isSafeInteger(value)) highestId = Math.max(highestId, value);
    }

    return `EMP${String(highestId + 1).padStart(3, "0")}`;
  };