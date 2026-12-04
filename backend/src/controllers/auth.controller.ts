import { Prisma } from '@prisma/client';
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

const createTenantSchema = z.object({
  name: z.string().trim().min(1, 'Nama wajib diisi'),
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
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

/**
 * Creates a new TENANT user (OWNER only). Returns 409 Conflict if email already exists.
 */
export async function createTenant(req: Request, res: Response): Promise<void> {
  const { name, email, password } = createTenantSchema.parse(req.body);
  const normalizedEmail = email.toLowerCase().trim();

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    throw new AppError('Email sudah terdaftar', 409);
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    const tenant = await prisma.user.create({
      data: {
        name,
        email: normalizedEmail,
        password: hashedPassword,
        role: 'TENANT',
      },
      select: safeUserSelect,
    });

    res.status(201).json({
      success: true,
      message: 'Tenant berhasil ditambahkan',
      data: { tenant },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Email sudah terdaftar', 409);
    }
    throw err;
  }
}
