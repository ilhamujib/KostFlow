import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

const LATE_FEE_PER_DAY = 10000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface AutomatedBillingResult {
  generatedInvoicesCount: number;
  updatedOverdueCount: number;
}

function formatPeriodMonthUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function buildInvoiceDueDate(referenceDate: Date, dueDateDay: number): Date {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(dueDateDay, 1), daysInMonth);
  return new Date(Date.UTC(year, month, clampedDay));
}

function calculateLateDays(dueDate: Date, referenceDate: Date): number {
  const diffMs = referenceDate.getTime() - dueDate.getTime();
  if (diffMs <= 0) {
    return 0;
  }
  return Math.max(1, Math.floor(diffMs / MS_PER_DAY));
}

/**
 * Runs automated monthly invoice generation for active leases and
 * recalculates OVERDUE statuses and late fees (Rp10.000/day) against `referenceDate`.
 */
export async function runAutomatedBilling(
  referenceDate: Date = new Date(),
): Promise<AutomatedBillingResult> {
  const periodMonth = formatPeriodMonthUTC(referenceDate);
  let generatedInvoicesCount = 0;
  let updatedOverdueCount = 0;

  // 1. Generate missing invoices for all active leases in the current YYYY-MM period
  const activeLeases = await prisma.lease.findMany({
    where: { isActive: true },
    include: { room: true },
  });

  for (const lease of activeLeases) {
    const existingInvoice = await prisma.invoice.findUnique({
      where: {
        leaseId_periodMonth: {
          leaseId: lease.id,
          periodMonth,
        },
      },
      select: { id: true },
    });

    if (existingInvoice) {
      continue;
    }

    try {
      await prisma.invoice.create({
        data: {
          leaseId: lease.id,
          periodMonth,
          amount: lease.room.monthlyPrice,
          lateFee: 0,
          status: 'UNPAID',
          dueDate: buildInvoiceDueDate(referenceDate, lease.dueDateDay),
        },
      });
      generatedInvoicesCount += 1;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        continue;
      }
      throw err;
    }
  }

  // 2. Mark overdue invoices (UNPAID or OVERDUE with dueDate < referenceDate) and calculate lateFee
  const overdueInvoices = await prisma.invoice.findMany({
    where: {
      status: { in: ['UNPAID', 'OVERDUE'] },
      dueDate: { lt: referenceDate },
    },
  });

  for (const invoice of overdueInvoices) {
    const lateDays = calculateLateDays(invoice.dueDate, referenceDate);
    const lateFee = lateDays * LATE_FEE_PER_DAY;

    if (invoice.status !== 'OVERDUE' || invoice.lateFee !== lateFee) {
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          status: 'OVERDUE',
          lateFee,
        },
      });
      updatedOverdueCount += 1;
    }
  }

  return {
    generatedInvoicesCount,
    updatedOverdueCount,
  };
}
