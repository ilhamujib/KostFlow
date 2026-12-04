import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma';

function formatPeriodMonth(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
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
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const twoMonthsAgoDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const currMonthPeriod = formatPeriodMonth(now);
  const prevMonthPeriod = formatPeriodMonth(prevMonthDate);

  const leaseAssignments = [
    { roomNumber: 'A-101', userId: budi.id, startDate: twoMonthsAgoDate, dueDateDay: 5 },
    { roomNumber: 'A-102', userId: siti.id, startDate: twoMonthsAgoDate, dueDateDay: 10 },
    { roomNumber: 'A-103', userId: andi.id, startDate: twoMonthsAgoDate, dueDateDay: 1 },
    { roomNumber: 'B-201', userId: budi.id, startDate: prevMonthDate, dueDateDay: 15 },
  ];

  const activeLeasesByRoom: Record<string, { id: number; roomId: number }> = {};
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
  const pastDue1 = new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000);
  const pastDue2 = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
  const pastPaid1 = new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000);
  const pastPaid2 = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);
  const futureDue1 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const invoiceDefinitions = [
    {
      leaseId: activeLeasesByRoom['A-101'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-101'].monthlyPrice,
      lateFee: 0,
      status: 'PAID',
      dueDate: new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), 5),
      paidAt: pastPaid1,
      paymentIdempotencyKey: `seed-paid-A-101-${prevMonthPeriod}`,
    },
    {
      leaseId: activeLeasesByRoom['A-101'].id,
      periodMonth: currMonthPeriod,
      amount: roomsByNumber['A-101'].monthlyPrice,
      lateFee: 0,
      status: 'UNPAID',
      dueDate: futureDue1,
      paidAt: null,
      paymentIdempotencyKey: null,
    },
    {
      leaseId: activeLeasesByRoom['A-102'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-102'].monthlyPrice,
      lateFee: 0,
      status: 'PAID',
      dueDate: new Date(prevMonthDate.getFullYear(), prevMonthDate.getMonth(), 10),
      paidAt: pastPaid2,
      paymentIdempotencyKey: `seed-paid-A-102-${prevMonthPeriod}`,
    },
    {
      leaseId: activeLeasesByRoom['A-103'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['A-103'].monthlyPrice,
      lateFee: 100000,
      status: 'OVERDUE',
      dueDate: pastDue1,
      paidAt: null,
      paymentIdempotencyKey: null,
    },
    {
      leaseId: activeLeasesByRoom['B-201'].id,
      periodMonth: prevMonthPeriod,
      amount: roomsByNumber['B-201'].monthlyPrice,
      lateFee: 125000,
      status: 'OVERDUE',
      dueDate: pastDue2,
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
