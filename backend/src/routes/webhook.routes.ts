import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/errorHandler';

const paymentWebhookSchema = z.object({
  invoiceId: z
    .number()
    .int('invoiceId harus berupa bilangan bulat')
    .positive('invoiceId harus lebih dari 0'),
  idempotencyKey: z.string().trim().min(1, 'idempotencyKey wajib diisi'),
  paidAmount: z.number().positive('paidAmount harus lebih dari 0'),
});

function isValidWebhookSignature(providedSignature: string, expectedSecret: string): boolean {
  const providedBuf = Buffer.from(providedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

const router = Router();

/**
 * POST /api/webhooks/payment
 * Public idempotent payment webhook verified via `x-webhook-signature` against `WEBHOOK_SECRET`.
 */
router.post('/payment', async (req: Request, res: Response) => {
  const webhookSecret = process.env.WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new AppError('WEBHOOK_SECRET is not configured', 500);
  }

  const rawSignature = req.headers['x-webhook-signature'];
  const signature = Array.isArray(rawSignature) ? rawSignature[0] : rawSignature;

  if (!signature || !isValidWebhookSignature(signature, webhookSecret)) {
    throw new AppError('Invalid webhook signature', 401);
  }

  const { invoiceId, idempotencyKey, paidAmount } = paymentWebhookSchema.parse(req.body ?? {});

  // 1. Idempotency check by paymentIdempotencyKey
  const existingByKey = await prisma.invoice.findUnique({
    where: { paymentIdempotencyKey: idempotencyKey },
  });

  if (existingByKey) {
    res.status(200).json({
      success: true,
      message: 'Payment already processed (idempotent)',
      data: {
        invoice: existingByKey,
        idempotent: true,
      },
    });
    return;
  }

  // 2. Lookup invoice and check if already PAID
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
  });

  if (!invoice) {
    throw new AppError('Invoice tidak ditemukan', 404);
  }

  if (invoice.status === 'PAID') {
    res.status(200).json({
      success: true,
      message: 'Payment already processed (idempotent)',
      data: {
        invoice,
        idempotent: true,
      },
    });
    return;
  }

  // 3. Verify payment amount covers principal + late fee
  const requiredAmount = invoice.amount + invoice.lateFee;
  if (paidAmount < requiredAmount) {
    throw new AppError(
      `Nominal pembayaran tidak mencukupi. Total tagihan adalah ${requiredAmount}`,
      400,
    );
  }

  // 4. Atomically mark invoice as PAID while guarding against concurrent duplicate webhooks
  try {
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          status: { not: 'PAID' },
        },
        data: {
          status: 'PAID',
          paidAt: new Date(),
          paymentIdempotencyKey: idempotencyKey,
        },
      });

      const currentInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
      });

      return {
        alreadyProcessed: updated.count === 0,
        invoice: currentInvoice,
      };
    });

    if (result.alreadyProcessed) {
      res.status(200).json({
        success: true,
        message: 'Payment already processed (idempotent)',
        data: {
          invoice: result.invoice,
          idempotent: true,
        },
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Pembayaran berhasil diproses',
      data: {
        invoice: result.invoice,
        idempotent: false,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const existing = await prisma.invoice.findUnique({
        where: { paymentIdempotencyKey: idempotencyKey },
      });
      res.status(200).json({
        success: true,
        message: 'Payment already processed (idempotent)',
        data: {
          invoice: existing,
          idempotent: true,
        },
      });
      return;
    }
    throw err;
  }
});

export default router;
