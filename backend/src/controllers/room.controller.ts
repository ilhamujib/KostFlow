import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';

const safeTenantSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

const createRoomSchema = z.object({
  roomNumber: z.string().trim().min(1, 'Nomor kamar wajib diisi'),
  type: z.string().trim().min(1, 'Tipe kamar wajib diisi'),
  monthlyPrice: z
    .number()
    .int('Harga bulanan harus berupa bilangan bulat')
    .positive('Harga bulanan harus lebih dari 0'),
});

const roomIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, 'ID kamar harus berupa angka bulat positif')
    .transform(Number)
    .refine((n) => n > 0, 'ID kamar harus lebih dari 0'),
});

const updateRoomStatusSchema = z.object({
  status: z.enum(['AVAILABLE', 'MAINTENANCE'], {
    message: 'Status kamar hanya dapat diubah ke AVAILABLE atau MAINTENANCE',
  }),
});

/**
 * Returns all rooms with their active tenant/lease info (if any) and room status summary.
 */
export async function getRooms(_req: Request, res: Response): Promise<void> {
  const rooms = await prisma.room.findMany({
    orderBy: { roomNumber: 'asc' },
    include: {
      leases: {
        where: { isActive: true },
        orderBy: { id: 'desc' },
        take: 1,
        include: {
          user: {
            select: safeTenantSelect,
          },
        },
      },
    },
  });

  const formattedRooms = rooms.map((room) => {
    const activeLease = room.leases[0] ?? null;
    return {
      id: room.id,
      roomNumber: room.roomNumber,
      type: room.type,
      monthlyPrice: room.monthlyPrice,
      status: room.status,
      activeLease: activeLease
        ? {
            id: activeLease.id,
            userId: activeLease.userId,
            startDate: activeLease.startDate,
            dueDateDay: activeLease.dueDateDay,
            isActive: activeLease.isActive,
            user: activeLease.user,
          }
        : null,
      activeTenant: activeLease ? activeLease.user : null,
    };
  });

  const summary = {
    total: rooms.length,
    available: rooms.filter((room) => room.status === 'AVAILABLE').length,
    occupied: rooms.filter((room) => room.status === 'OCCUPIED').length,
    maintenance: rooms.filter((room) => room.status === 'MAINTENANCE').length,
  };

  res.status(200).json({
    success: true,
    message: 'Daftar kamar berhasil diambil',
    data: {
      rooms: formattedRooms,
      summary,
    },
  });
}

/**
 * Creates a new room (OWNER only). Returns 409 Conflict if roomNumber already exists.
 */
export async function createRoom(req: Request, res: Response): Promise<void> {
  const { roomNumber, type, monthlyPrice } = createRoomSchema.parse(req.body);

  const existingRoom = await prisma.room.findUnique({
    where: { roomNumber },
  });

  if (existingRoom) {
    throw new AppError('Nomor kamar sudah terdaftar', 409);
  }

  try {
    const room = await prisma.room.create({
      data: {
        roomNumber,
        type,
        monthlyPrice,
        status: 'AVAILABLE',
      },
    });

    res.status(201).json({
      success: true,
      message: 'Kamar berhasil ditambahkan',
      data: { room },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw new AppError('Nomor kamar sudah terdaftar', 409);
    }
    throw err;
  }
}

/**
 * Updates a room's status to AVAILABLE or MAINTENANCE (OWNER only) when no active lease exists.
 */
export async function updateRoomStatus(req: Request, res: Response): Promise<void> {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const { id: roomId } = roomIdParamSchema.parse({ id: rawId });
  const { status } = updateRoomStatusSchema.parse(req.body);

  const updatedRoom = await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      throw new AppError('Kamar tidak ditemukan', 404);
    }

    const activeLease = await tx.lease.findFirst({
      where: { roomId, isActive: true },
    });

    if (activeLease) {
      throw new AppError(
        'Tidak dapat mengubah status kamar karena masih memiliki sewa aktif',
        409,
      );
    }

    return tx.room.update({
      where: { id: roomId },
      data: { status },
    });
  });

  res.status(200).json({
    success: true,
    message: 'Status kamar berhasil diperbarui',
    data: { room: updatedRoom },
  });
}
