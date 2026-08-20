import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not defined");
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  const adminName = process.env.ADMIN_NAME;
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminLoginId = process.env.ADMIN_LOGIN_ID;

  console.log("Admin ENV:", {
    adminName,
    adminEmail,
    adminLoginId,
  });

  if (!adminName || !adminEmail || !adminPassword || !adminLoginId) {
    throw new Error(
      "ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_LOGIN_ID are required"
    );
  }

  const hashedPassword = await bcrypt.hash(adminPassword, 12);

  const admin = await prisma.user.upsert({
    where: {
      email: adminEmail,
    },

    update: {
      name: adminName,
      loginId: adminLoginId,
      password: hashedPassword,
      role: "ADMIN",
      status: "active",
      profileCompleted: true,
    },

    create: {
      name: adminName,
      email: adminEmail,
      loginId: adminLoginId,
      password: hashedPassword,
      role: "ADMIN",
      status: "active",
      profileCompleted: true,
    },
  });

  console.log("=================================");
  console.log("ADMIN SEEDED SUCCESSFULLY");
  console.log("=================================");
  console.log("ID:", admin.id);
  console.log("Name:", admin.name);
  console.log("Email:", admin.email);
  console.log("Login ID:", admin.loginId);
  console.log("Role:", admin.role);
  console.log("=================================");
}

main()
  .catch((error) => {
    console.error("Admin seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });