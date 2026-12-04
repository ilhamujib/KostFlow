import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma';

const LATE_FEE_PER_DAY = 10000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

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

function calculateOverdueLateFee(dueDate: Date, referenceDate: Date): number {
  return (
    Math.max(
      1,
      Math.floor((referenceDate.getTime() - dueDate.getTime()) / MS_PER_DAY),
    ) * LATE_FEE_PER_DAY
  );
}

async function main() {
  const hashedPassword = await bcrypt.hash('demo123', 10);

  // 1. Upsert Users (1 Owner, 3 Tenants)
  const owner = await prisma.user.upsert({
    where: { email: 'owner@kostflow.id' },
    update: { name: 'Owner KostFlow', password: hashedPassword, role: 'OWNER' },
    create: {
      name: 'Owner KostFlow',
      email: 'owner@kostflow.id',
      password: hashedPassword,
      role: 'OWNER',
    },
  });

  const budi = await prisma.user.upsert({
    where: { email: 'budi@kostflow.id' },
    update: { name: 'Budi Santoso', password: hashedPassword, role: 'TENANT' },
    create: {
      name: 'Budi Santoso',
      email: 'budi@kostflow.id',
      password: hashedPassword,
      role: 'TENANT',
    },
  });

  const siti = await prisma.user.upsert({
    where: { email: 'siti@kostflow.id' },
    update: { name: 'Siti Aminah', password: hashedPassword, role: 'TENANT' },
    create: {
      name: 'Siti Aminah',
      email: 'siti@kostflow.id',
      password: hashedPassword,
      role: 'TENANT',
    },
  });

  const andi = await prisma.user.upsert({
    where: { email: 'andi@kostflow.id' },
    update: { name: 'Andi Wijaya', password: hashedPassword, role: 'TENANT' },
    create: {
      name: 'Andi Wijaya',
      email: 'andi@kostflow.id',
      password: hashedPassword,
      role: 'TENANT',
    },
  });

  // 2. Upsert 6 Rooms (4 OCCUPIED, 2 AVAILABLE)
  const roomDefinitions = [
    { roomNumber: 'A-101', type: 'Standard', monthlyPrice: 1500000, status: 'OCCUPIED' },
    { roomNumber: 'A-102', type: 'Standard', monthlyPrice: 1500000, status: 'OCCUPIED' },
    { roomNumber: 'A-103', type: 'Deluxe', monthlyPrice: 2000000, status: 'OCCUPIED' },
    { roomNumber: 'A-104', type: 'Standard', monthlyPrice: 1500000, status: 'AVAILABLE' },
    { roomNumber: 'B-201', type: 'VIP', monthlyPrice: 2500000, status: 'OCCUPIED' },
    { roomNumber: 'B-202', type: 'VIP', monthlyPrice: 2500000, status: 'AVAILABLE' },
  ];

  const roomsByNumber: Record<string, { id: number; monthlyPrice: number }> = {};
  for (const r of roomDefinitions) {
    const room = await prisma.room.upsert({
      where: { roomNumber: r.roomNumber },
      update: {
        type: r.type,
        monthlyPrice: r.monthlyPrice,
        status: r.status,
      },
      create: r,
    });
    roomsByNumber[r.roomNumber] = room;
  }

  // 3. Idempotently ensure 4 active Leases for the 4 OCCUPIED rooms
  const now = new Date();
  const prevMonthDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
  );
  const twoMonthsAgoDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1),
  );
  const currMonthPeriod = formatPeriodMonthUTC(now);
  const prevMonthPeriod = formatPeriodMonthUTC(prevMonthDate);

  const leaseAssignments = [
    { roomNumber: 'A-101', userId: budi.id, startDate: twoMonthsAgoDate, dueDateDay: 5 },
    { roomNumber: 'A-102', userId: siti.id, startDate: twoMonthsAgoDate, dueDateDay: 10 },
    { roomNumber: 'A-103', userId: andi.id, startDate: twoMonthsAgoDate, dueDateDay: 1 },
    { roomNumber: 'B-201', userId: budi.id, startDate: prevMonthDate, dueDateDay: 15 },
  ];

  const activeLeasesByRoom: Record<
    string,
    { id: number; roomId: number; dueDateDay: number }
  > = {};
  for (const assignment of leaseAssignments) {
    const room = roomsByNumber[assignment.roomNumber];
    const existing = await prisma.lease.findFirst({
      where: { roomId: room.id, isActive: true },
    });

    const lease = existing
      ? await prisma.lease.update({
          where: { id: existing.id },
          data: {
            userId: assignment.userId,
            startDate: assignment.startDate,
            dueDateDay: assignment.dueDateDay,
            isActive: true,
          },
        })
      : await prisma.lease.create({
          data: {
            userId: assignment.userId,
            roomId: room.id,
            startDate: assignment.startDate,
            dueDateDay: assignment.dueDateDay,
            isActive: true,
          },
        });

    activeLeasesByRoom[assignment.roomNumber] = lease;
  }

  // 4. Upsert 5 Invoices (combination of PAID, UNPAID, and OVERDUE)
  const a101PrevDueDate = buildInvoiceDueDate(
    prevMonthDate,
    activeLeasesByRoom['A-101'].dueDateDay,
  );
  const a101CurrDueDate = buildInvoiceDueDate(
    now,
    activeLeasesByRoom['A-101'].dueDateDay,
  );
  const a102PrevDueDate = buildInvoiceDueDate(
    prevMonthDate,
    activeLeasesByRoom['A-102'].dueDateDay,
  );
  const a103PrevDueDate = buildInvoiceDueDate(
    prevMonthDate,
    activeLeasesByRoom['A-103'].dueDateDay,
  );
  const b201PrevDueDate = buildInvoiceDueDate(
    prevMonthDate,
    activeLeasesByRoom['B-201'].dueDateDay,
  );

  const a101PrevPaidAt = new Date(a101PrevDueDate.getTime() - MS_PER_DAY);
  const a102PrevPaidAt = new Date(a102PrevDueDate.getTime() - 2 * MS_PER_DAY);
  const a101CurrIsOverdue = a101CurrDueDate.getTime() < now.getTime();

  const invoiceDefinitions = [
    {
      leaseId: activeLeasesByRoom['A-101'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-101'].monthlyPrice,
      lateFee: 0,
      status: 'PAID',
      dueDate: a101PrevDueDate,
      paidAt: a101PrevPaidAt,
      paymentIdempotencyKey: `seed-paid-A-101-${prevMonthPeriod}`,
    },
    {
      leaseId: activeLeasesByRoom['A-101'].id,
      periodMonth: currMonthPeriod,
      amount: roomsByNumber['A-101'].monthlyPrice,
      lateFee: a101CurrIsOverdue
        ? calculateOverdueLateFee(a101CurrDueDate, now)
        : 0,
      status: a101CurrIsOverdue ? 'OVERDUE' : 'UNPAID',
      dueDate: a101CurrDueDate,
      paidAt: null,
      paymentIdempotencyKey: null,
    },
    {
      leaseId: activeLeasesByRoom['A-102'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-102'].monthlyPrice,
      lateFee: 0,
      status: 'PAID',
      dueDate: a102PrevDueDate,
      paidAt: a102PrevPaidAt,
      paymentIdempotencyKey: `seed-paid-A-102-${prevMonthPeriod}`,
    },
    {
      leaseId: activeLeasesByRoom['A-103'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-103'].monthlyPrice,
      lateFee: calculateOverdueLateFee(a103PrevDueDate, now),
      status: 'OVERDUE',
      dueDate: a103PrevDueDate,
      paidAt: null,
      paymentIdempotencyKey: null,
    },
    {
      leaseId: activeLeasesByRoom['B-201'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['B-201'].monthlyPrice,
      lateFee: calculateOverdueLateFee(b201PrevDueDate, now),
      status: 'OVERDUE',
      dueDate: b201PrevDueDate,
      paidAt: null,
      paymentIdempotencyKey: null,
    },
  ];

  for (const inv of invoiceDefinitions) {
    await prisma.invoice.upsert({
      where: {
        leaseId_periodMonth: {
          leaseId: inv.leaseId,
          periodMonth: inv.periodMonth,
        },
      },
      update: {
        amount: inv.amount,
        lateFee: inv.lateFee,
        status: inv.status,
        dueDate: inv.dueDate,
        paidAt: inv.paidAt,
        paymentIdempotencyKey: inv.paymentIdempotencyKey,
      },
      create: inv,
    });
  }

  console.log('Seed completed successfully:', {
    owner: owner.email,
    tenants: [budi.email, siti.email, andi.email],
    roomsCount: roomDefinitions.length,
    activeLeasesCount: leaseAssignments.length,
    invoicesCount: invoiceDefinitions.length,
  });
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
