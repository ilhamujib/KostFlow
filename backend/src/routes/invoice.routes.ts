import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, authorizeRole } from '../middlewares/auth';
import { AppError } from '../middlewares/errorHandler';
import { runAutomatedBilling } from '../services/billing.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
} as const;

const simulateBillingSchema = z.object({
  simulateDaysForward: z
    .number()
    .int('simulateDaysForward harus berupa bilangan bulat')
    .min(0, 'simulateDaysForward minimal 0')
    .max(3650, 'simulateDaysForward maksimal 3650 hari')
    .optional()
    .default(0),
});

const router = Router();

/**
 * GET /api/invoices
 * OWNER sees all invoices plus revenue (PAID) and outstanding (UNPAID/OVERDUE) summary.
 * TENANT sees only their own invoices.
 */
router.get('/', authenticate, async (req: Request, res: Response) => {
  if (!req.user) {
    throw new AppError('Unauthorized', 401);
  }

  const isOwner = req.user.role === 'OWNER';

  const invoices = await prisma.invoice.findMany({
    where: isOwner ? undefined : { lease: { userId: req.user.id } },
    orderBy: { id: 'desc' },
    include: {
      lease: {
        include: {
          user: {
            select: safeUserSelect,
          },
          room: true,
        },
      },
    },
  });

  if (isOwner) {
    let totalRevenue = 0;
    let totalOutstanding = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let overdueCount = 0;

    for (const invoice of invoices) {
      const totalAmount = invoice.amount + invoice.lateFee;
      if (invoice.status === 'PAID') {
        totalRevenue += totalAmount;
        paidCount += 1;
      } else if (invoice.status === 'UNPAID') {
        totalOutstanding += totalAmount;
        unpaidCount += 1;
      } else if (invoice.status === 'OVERDUE') {
        totalOutstanding += totalAmount;
        overdueCount += 1;
      }
    }

    res.status(200).json({
      success: true,
      message: 'Daftar tagihan berhasil diambil',
      data: {
        invoices,
        summary: {
          totalRevenue,
          totalOutstanding,
          paidCount,
          unpaidCount,
          overdueCount,
        },
      },
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: 'Daftar tagihan berhasil diambil',
    data: {
      invoices,
    },
  });
});

/**
 * POST /api/invoices/simulate-billing
 * OWNER-only endpoint that runs automated billing immediately,
 * optionally shifting the reference date forward by `simulateDaysForward` days.
 */
router.post(
  '/simulate-billing',
  authenticate,
  authorizeRole(['OWNER']),
  async (req: Request, res: Response) => {
    const { simulateDaysForward } = simulateBillingSchema.parse(req.body ?? {});
    const referenceDate = new Date(Date.now() + simulateDaysForward * MS_PER_DAY);

    const summary = await runAutomatedBilling(referenceDate);

    res.status(200).json({
      success: true,
      message: 'Simulasi penagihan otomatis berhasil dijalankan',
      data: {
        ...summary,
        referenceDate: referenceDate.toISOString(),
        simulateDaysForward,
      },
    });
  },
);

export default router;
