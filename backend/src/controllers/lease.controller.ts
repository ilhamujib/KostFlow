import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

const createLeaseSchema = z.object({
  userId: z
    .number()
    .int('userId harus berupa bilangan bulat')
    .positive('userId harus lebih dari 0'),
  roomId: z
    .number()
    .int('roomId harus berupa bilangan bulat')
    .positive('roomId harus lebih dari 0'),
  startDate: z
    .union([z.string().trim().min(1, 'Tanggal mulai wajib diisi'), z.date()])
    .transform((val) => (val instanceof Date ? val : new Date(val)))
    .refine((date) => !Number.isNaN(date.getTime()), 'Format startDate tidak valid'),
  dueDateDay: z
    .number()
    .int('dueDateDay harus berupa bilangan bulat')
    .min(1, 'dueDateDay minimal 1')
    .max(31, 'dueDateDay maksimal 31'),
});

const leaseIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'ID sewa harus berupa angka bulat positif')
    .transform(Number)
    .refine((n) => n > 0, 'ID sewa harus lebih dari 0'),
});

function formatPeriodMonthUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function buildFirstInvoiceDueDate(startDate: Date, dueDateDay: number): Date {
  const year = startDate.getUTCFullYear();
  const month = startDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const clampedDay = Math.min(dueDateDay, daysInMonth);
  return new Date(Date.UTC(year, month, clampedDay));
}

/**
 * Returns active leases with user & room data.
 * OWNER sees all active leases; TENANT sees only their own active leases.
 */
export async function getLeases(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new AppError('Unauthorized', 401);
  }

  const whereClause =
    req.user.role === 'OWNER'
      ? { isActive: true }
      : { isActive: true, userId: req.user.id };

  const leases = await prisma.lease.findMany({
    where: whereClause,
    orderBy: { id: 'desc' },
    include: {
      user: {
        select: safeUserSelect,
      },
      room: true,
    },
  });

  res.status(200).json({
    success: true,
    message: 'Daftar sewa berhasil diambil',
    data: { leases },
  });
}

/**
 * Atomically creates a new lease, marks the room OCCUPIED, and issues the first month's UNPAID invoice.
 * Uses conditional room.updateMany inside prisma.$transaction to prevent double-booking race conditions.
 */
export async function createLease(req: Request, res: Response): Promise<void> {
  const { userId, roomId, startDate, dueDateDay } = createLeaseSchema.parse(req.body);

  const tenant = await prisma.user.findUnique({
    where: { id: userId },
    select: safeUserSelect,
  });

  if (!tenant) {
    throw new AppError('Penyewa tidak ditemukan', 404);
  }

  if (tenant.role !== 'TENANT') {
    throw new AppError('User yang dipilih bukan penyewa (TENANT)', 400);
  }

  const periodMonth = formatPeriodMonthUTC(startDate);
  const dueDate = buildFirstInvoiceDueDate(startDate, dueDateDay);

  const result = await prisma.$transaction(async (tx) => {
    // Atomic conditional update as the first statement to prevent race conditions & SQLite read->write lock upgrades.
    const claimedRoom = await tx.room.updateMany({
      where: {
        id: roomId,
        status: 'AVAILABLE',
      },
      data: {
        status: 'OCCUPIED',
      },
    });

    if (claimedRoom.count === 0) {
      const existingRoom = await tx.room.findUnique({
        where: { id: roomId },
        select: { id: true },
      });

      if (!existingRoom) {
        throw new AppError('Kamar tidak ditemukan', 404);
      }

      throw new AppError('Kamar sudah terisi atau tidak tersedia', 409);
    }

    const room = await tx.room.findUniqueOrThrow({
      where: { id: roomId },
    });

    const lease = await tx.lease.create({
      data: {
        userId,
        roomId,
        startDate,
        dueDateDay,
        isActive: true,
      },
      include: {
        user: {
          select: safeUserSelect,
        },
        room: true,
      },
    });

    const invoice = await tx.invoice.create({
      data: {
        leaseId: lease.id,
        periodMonth,
        amount: room.monthlyPrice,
        lateFee: 0,
        status: 'UNPAID',
        dueDate,
      },
    });

    return { lease, invoice };
  });

  res.status(201).json({
    success: true,
    message: 'Sewa berhasil dibuat dan tagihan bulan pertama diterbitkan',
    data: result,
  });
}

/**
 * Atomically terminates an active lease (isActive: false) and restores the room's status to AVAILABLE.
 */
export async function terminateLease(req: Request, res: Response): Promise<void> {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { id: leaseId } = leaseIdParamSchema.parse({ id: rawId });

  const terminatedLease = await prisma.$transaction(async (tx) => {
    const updated = await tx.lease.updateMany({
      where: {
        id: leaseId,
        isActive: true,
      },
      data: {
        isActive: false,
      },
    });

    if (updated.count === 0) {
      const existingLease = await tx.lease.findUnique({
        where: { id: leaseId },
        select: { id: true },
      });

      if (!existingLease) {
        throw new AppError('Data sewa tidak ditemukan', 404);
      }

      throw new AppError('Sewa sudah tidak aktif', 409);
    }

    const leaseRecord = await tx.lease.findUniqueOrThrow({
      where: { id: leaseId },
      select: { roomId: true },
    });

    await tx.room.update({
      where: { id: leaseRecord.roomId },
      data: { status: 'AVAILABLE' },
    });

    return tx.lease.findUniqueOrThrow({
      where: { id: leaseId },
      include: {
        user: {
          select: safeUserSelect,
        },
        room: true,
      },
    });
  });

  res.status(200).json({
    success: true,
    message: 'Sewa berhasil diakhiri dan status kamar dikembalikan menjadi AVAILABLE',
    data: { lease: terminatedLease },
  });
}
