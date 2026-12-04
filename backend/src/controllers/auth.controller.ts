import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';

const loginSchema = z.object({
  email: z.string().email('Format email tidak valid'),
  password: z.string().min(1, 'Password wajib diisi'),
});

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
} as const;

/**
 * Authenticates a user with email & password and returns a signed JWT plus user profile.
 */
export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = loginSchema.parse(req.body);

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
  });

  if (!user) {
    throw new AppError('Email atau password salah', 401);
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw new AppError('Email atau password salah', 401);
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new AppError('JWT_SECRET is not configured', 500);
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    jwtSecret,
    { expiresIn: '1d' },
  );

  res.status(200).json({
    success: true,
    message: 'Login berhasil',
    data: {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    },
  });
}

/**
 * Returns the authenticated user's profile without the password hash.
 */
export async function getMe(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new AppError('Unauthorized', 401);
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: safeUserSelect,
  });

  if (!user) {
    throw new AppError('User tidak ditemukan', 404);
  }

  res.status(200).json({
    success: true,
    message: 'Profil user berhasil diambil',
    data: { user },
  });
}

/**
 * Returns all users with role TENANT (excluding password) for owner lease assignment dropdowns.
 */
export async function getTenants(_req: Request, res: Response): Promise<void> {
  const tenants = await prisma.user.findMany({
    where: { role: 'TENANT' },
    select: safeUserSelect,
    orderBy: { id: 'asc' },
  });

  res.status(200).json({
    success: true,
    message: 'Daftar tenant berhasil diambil',
    data: { tenants },
  });
}
