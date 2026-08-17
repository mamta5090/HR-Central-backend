import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import prisma from "../config/prisma.js";
import config from "../config/index.js";

const PUBLIC_FIELDS = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true };

const signToken = (user: { id: number; email: string; role: string }): string => {
  const options: SignOptions = { expiresIn: config.jwt.expiresIn as SignOptions["expiresIn"] };
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    config.jwt.secret,
    options
  );
};

const toPublicUser = (user: {
  id: number;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
}) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  createdAt: user.createdAt,
});

export const register = async (req: Request, res: Response): Promise<void> => {
  const { name, email, password } = req.body || {};

  if (!name || !email || !password) {
    res.status(400).json({ message: "name, email and password are required" });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ message: "Password must be at least 8 characters long" });
    return;
  }

  const normalizedEmail = String(email).trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    res.status(409).json({ message: "Email is already registered" });
    return;
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: { name: name.trim(), email: normalizedEmail, password: hashedPassword },
  });

  const token = signToken(user);
  res.status(201).json({ user: toPublicUser(user), token });
};

export const login = async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    res.status(400).json({ message: "email and password are required" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
  });

  if (!user || !(await bcrypt.compare(password, user.password))) {
    res.status(401).json({ message: "Invalid email or password" });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ message: "Account is deactivated" });
    return;
  }

  const token = signToken(user);
  res.json({ user: toPublicUser(user), token });
};

export const getMe = async (req: Request, res: Response): Promise<void> => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: PUBLIC_FIELDS,
  });
  res.json({ user });
};
