import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BACKEND_ROOT = path.resolve(__dirname, '..');
const TEST_DB_PATH = path.resolve(BACKEND_ROOT, 'prisma', `test-${process.pid}.db`);
const TEST_DB_URL = `file:${TEST_DB_PATH}`;
const TEST_JWT_SECRET = 'kostflow-test-jwt-secret';
const TEST_WEBHOOK_SECRET = 'kostflow-test-webhook-secret';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

let app: Express;
let prisma: PrismaClient;

let ownerToken: string;
let tenantToken: string;
let tenant1Id: number;
let tenant2Id: number;

function cleanupTestDbFiles(): void {
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    const filePath = `${TEST_DB_PATH}${suffix}`;
    if (fs.existsSync(filePath)) {
      fs.rmSync(filePath, { force: true });
    }
  }
}

beforeAll(async () => {
  cleanupTestDbFiles();

  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const prismaBin = path.resolve(BACKEND_ROOT, 'node_modules', '.bin', 'prisma');
  execFileSync(prismaBin, ['db', 'push', '--skip-generate'], {
    cwd: BACKEND_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DB_URL,
    },
    stdio: 'pipe',
  });

  const prismaModule = await import('../src/config/prisma');
  const appModule = await import('../src/app');
  prisma = prismaModule.prisma;
  app = appModule.app;

  const hashedPassword = await bcrypt.hash('demo123', 10);

  await prisma.user.create({
    data: {
      name: 'Owner Test',
      email: 'owner@kostflow.id',
      password: hashedPassword,
      role: 'OWNER',
    },
  });

  const tenant1 = await prisma.user.create({
    data: {
      name: 'Budi Test',
      email: 'budi@kostflow.id',
      password: hashedPassword,
      role: 'TENANT',
    },
  });

  const tenant2 = await prisma.user.create({
    data: {
      name: 'Siti Test',
      email: 'siti@kostflow.id',
      password: hashedPassword,
      role: 'TENANT',
    },
  });

  tenant1Id = tenant1.id;
  tenant2Id = tenant2.id;

  const ownerLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'owner@kostflow.id', password: 'demo123' });
  ownerToken = ownerLogin.body.data.token;

  const tenantLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'budi@kostflow.id', password: 'demo123' });
  tenantToken = tenantLogin.body.data.token;
});

afterAll(async () => {
  if (prisma) {
    await prisma.$disconnect();
  }
  cleanupTestDbFiles();
});

describe('KostFlow API Integration Tests', () => {
  describe('0. Swagger UI Documentation', () => {
    it('serves Swagger UI at GET /api-docs/', async () => {
      const res = await request(app).get('/api-docs/');
      expect(res.status).toBe(200);
      expect(res.text).toContain('Swagger UI');
    });
  });

  describe('1. Auth & RBAC', () => {
    it('allows Owner to login and returns 200 with JWT token', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'owner@kostflow.id', password: 'demo123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeTypeOf('string');
      expect(res.body.data.user.role).toBe('OWNER');
      expect(res.body.data.user.email).toBe('owner@kostflow.id');
    });

    it('rejects Tenant accessing POST /api/rooms with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/rooms')
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({
          roomNumber: 'T-999',
          type: 'Standard',
          monthlyPrice: 1500000,
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('allows Owner to create a new tenant via POST /api/users/tenants (201) with forced TENANT role and without password field', async () => {
      const res = await request(app)
        .post('/api/users/tenants')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Dewi Lestari',
          email: 'DEWI@kostflow.id',
          password: 'password123',
          role: 'OWNER',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tenant).toMatchObject({
        name: 'Dewi Lestari',
        email: 'dewi@kostflow.id',
        role: 'TENANT',
      });
      expect(res.body.data.tenant).not.toHaveProperty('password');

      // Verify password was properly hashed by logging in as the newly created tenant
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'dewi@kostflow.id', password: 'password123' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.user.role).toBe('TENANT');
    });

    it('rejects duplicate email on POST /api/users/tenants with 409 Conflict', async () => {
      const res = await request(app)
        .post('/api/users/tenants')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          name: 'Dewi Duplikat',
          email: 'dewi@kostflow.id',
          password: 'password123',
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBeTruthy();
    });

    it('rejects Tenant accessing POST /api/users/tenants with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/users/tenants')
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({
          name: 'Blocked Tenant',
          email: 'blocked@kostflow.id',
          password: 'password123',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('2. Atomic Transaction & Anti-Double Booking', () => {
    it('handles 2 parallel POST /api/leases for the same AVAILABLE room: exactly 1 succeeds (201) and 1 fails (409)', async () => {
      const room = await prisma.room.create({
        data: {
          roomNumber: 'RACE-101',
          type: 'Deluxe',
          monthlyPrice: 2000000,
          status: 'AVAILABLE',
        },
      });

      const startDate = new Date().toISOString();

      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/leases')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            userId: tenant1Id,
            roomId: room.id,
            startDate,
            dueDateDay: 10,
          }),
        request(app)
          .post('/api/leases')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({
            userId: tenant2Id,
            roomId: room.id,
            startDate,
            dueDateDay: 10,
          }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const updatedRoom = await prisma.room.findUniqueOrThrow({
        where: { id: room.id },
      });
      expect(updatedRoom.status).toBe('OCCUPIED');

      const activeLeases = await prisma.lease.findMany({
        where: { roomId: room.id, isActive: true },
        include: { invoices: true },
      });
      expect(activeLeases).toHaveLength(1);
      expect(activeLeases[0].invoices).toHaveLength(1);
      expect(activeLeases[0].invoices[0].status).toBe('UNPAID');
    });
  });

  describe('3. Webhook Signature & Idempotency', () => {
    it('rejects missing/wrong signature (401), pays invoice on valid first call (200), and stays idempotent on duplicate key (200 without changing paidAt)', async () => {
      const room = await prisma.room.create({
        data: {
          roomNumber: 'WH-201',
          type: 'Standard',
          monthlyPrice: 1500000,
          status: 'OCCUPIED',
        },
      });

      const lease = await prisma.lease.create({
        data: {
          userId: tenant1Id,
          roomId: room.id,
          startDate: new Date(),
          dueDateDay: 15,
          isActive: true,
        },
      });

      const invoice = await prisma.invoice.create({
        data: {
          leaseId: lease.id,
          periodMonth: '2026-01',
          amount: 1500000,
          lateFee: 0,
          status: 'UNPAID',
          dueDate: new Date(Date.now() + 7 * MS_PER_DAY),
        },
      });

      const payload = {
        invoiceId: invoice.id,
        idempotencyKey: `idem-test-invoice-${invoice.id}`,
        paidAmount: 1500000,
      };

      // Missing signature -> 401
      const noSigRes = await request(app).post('/api/webhooks/payment').send(payload);
      expect(noSigRes.status).toBe(401);
      expect(noSigRes.body.success).toBe(false);

      // Invalid signature -> 401
      const wrongSigRes = await request(app)
        .post('/api/webhooks/payment')
        .set('x-webhook-signature', 'wrong-secret-value')
        .send(payload);
      expect(wrongSigRes.status).toBe(401);
      expect(wrongSigRes.body.success).toBe(false);

      // First valid webhook call -> 200 and marks invoice PAID
      const firstValidRes = await request(app)
        .post('/api/webhooks/payment')
        .set('x-webhook-signature', TEST_WEBHOOK_SECRET)
        .send(payload);

      expect(firstValidRes.status).toBe(200);
      expect(firstValidRes.body.success).toBe(true);
      expect(firstValidRes.body.data.idempotent).toBe(false);
      expect(firstValidRes.body.data.invoice.status).toBe('PAID');
      expect(firstValidRes.body.data.invoice.paidAt).toBeTruthy();

      const originalPaidAt: string = firstValidRes.body.data.invoice.paidAt;

      // Small delay to ensure a non-idempotent update would produce a different timestamp
      await new Promise((resolve) => setTimeout(resolve, 25));

      // Second call with the same idempotencyKey -> 200 without error & paidAt unchanged
      const duplicateRes = await request(app)
        .post('/api/webhooks/payment')
        .set('x-webhook-signature', TEST_WEBHOOK_SECRET)
        .send(payload);

      expect(duplicateRes.status).toBe(200);
      expect(duplicateRes.body.success).toBe(true);
      expect(duplicateRes.body.data.idempotent).toBe(true);
      expect(duplicateRes.body.data.invoice.status).toBe('PAID');
      expect(duplicateRes.body.data.invoice.paidAt).toBe(originalPaidAt);

      const persistedInvoice = await prisma.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
      });
      expect(persistedInvoice.status).toBe('PAID');
      expect(persistedInvoice.paidAt?.toISOString()).toBe(originalPaidAt);
    });
  });

  describe('4. Automated Billing', () => {
    it('marks due invoice as OVERDUE and computes lateFee > 0 when simulating 5 days forward', async () => {
      const room = await prisma.room.create({
        data: {
          roomNumber: 'BILL-301',
          type: 'VIP',
          monthlyPrice: 2500000,
          status: 'OCCUPIED',
        },
      });

      const lease = await prisma.lease.create({
        data: {
          userId: tenant2Id,
          roomId: room.id,
          startDate: new Date(),
          dueDateDay: 5,
          isActive: true,
        },
      });

      // Invoice due 1 day from now: UNPAID today, but 4 days overdue when simulated 5 days forward
      const invoice = await prisma.invoice.create({
        data: {
          leaseId: lease.id,
          periodMonth: '2026-02',
          amount: 2500000,
          lateFee: 0,
          status: 'UNPAID',
          dueDate: new Date(Date.now() + 1 * MS_PER_DAY),
        },
      });

      const res = await request(app)
        .post('/api/invoices/simulate-billing')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ simulateDaysForward: 5 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.simulateDaysForward).toBe(5);
      expect(res.body.data.updatedOverdueCount).toBeGreaterThanOrEqual(1);

      const updatedInvoice = await prisma.invoice.findUniqueOrThrow({
        where: { id: invoice.id },
      });
      expect(updatedInvoice.status).toBe('OVERDUE');
      expect(updatedInvoice.lateFee).toBeGreaterThan(0);
    });
  });
});
