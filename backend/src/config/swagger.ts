import type { JsonObject } from 'swagger-ui-express';

export const swaggerDocument: JsonObject = {
  openapi: '3.0.3',
  info: {
    title: 'KostFlow API',
    version: '1.0.0',
    description:
      'REST API untuk manajemen kost, kontrak sewa atomik, penagihan otomatis, dan payment webhook idempotent KostFlow.',
  },
  servers: [
    {
      url: 'http://localhost:4000',
      description: 'Local development server',
    },
  ],
  tags: [
    { name: 'Health', description: 'Pemeriksaan status server' },
    { name: 'Auth', description: 'Autentikasi JWT & profil pengguna' },
    { name: 'Users', description: 'Manajemen daftar penyewa (Tenant)' },
    { name: 'Rooms', description: 'Manajemen kamar kost & status ketersediaan' },
    { name: 'Leases', description: 'Kontrak sewa kamar dengan transaksi atomik' },
    { name: 'Invoices', description: 'Tagihan bulanan & simulasi penagihan otomatis' },
    { name: 'Webhooks', description: 'Payment gateway webhook dengan validasi signature & idempotency' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Masukkan JWT token yang didapat dari POST /api/auth/login',
      },
      webhookSignature: {
        type: 'apiKey',
        in: 'header',
        name: 'x-webhook-signature',
        description: 'Secret key yang sesuai dengan environment variable WEBHOOK_SECRET',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Validation error' },
          errors: {
            nullable: true,
            example: [{ path: 'email', message: 'Format email tidak valid' }],
          },
        },
        required: ['success', 'message', 'errors'],
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Owner KostFlow' },
          email: { type: 'string', format: 'email', example: 'owner@kostflow.id' },
          role: { type: 'string', enum: ['OWNER', 'TENANT'], example: 'OWNER' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Room: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          roomNumber: { type: 'string', example: 'A-101' },
          type: { type: 'string', example: 'Standard' },
          monthlyPrice: { type: 'integer', example: 1500000 },
          status: {
            type: 'string',
            enum: ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'],
            example: 'AVAILABLE',
          },
        },
      },
      Lease: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          userId: { type: 'integer', example: 2 },
          roomId: { type: 'integer', example: 4 },
          startDate: { type: 'string', format: 'date-time', example: '2026-01-01T00:00:00.000Z' },
          dueDateDay: { type: 'integer', minimum: 1, maximum: 31, example: 10 },
          isActive: { type: 'boolean', example: true },
          user: { $ref: '#/components/schemas/User' },
          room: { $ref: '#/components/schemas/Room' },
        },
      },
      Invoice: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          leaseId: { type: 'integer', example: 1 },
          periodMonth: { type: 'string', example: '2026-01' },
          amount: { type: 'integer', example: 1500000 },
          lateFee: { type: 'integer', example: 0 },
          status: {
            type: 'string',
            enum: ['UNPAID', 'PAID', 'OVERDUE'],
            example: 'UNPAID',
          },
          dueDate: { type: 'string', format: 'date-time', example: '2026-01-10T00:00:00.000Z' },
          paidAt: { type: 'string', format: 'date-time', nullable: true, example: null },
          paymentIdempotencyKey: { type: 'string', nullable: true, example: null },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'owner@kostflow.id' },
          password: { type: 'string', example: 'demo123' },
        },
      },
      CreateTenantRequest: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', example: 'Dewi Lestari' },
          email: { type: 'string', format: 'email', example: 'dewi@kostflow.id' },
          password: { type: 'string', minLength: 6, example: 'demo123' },
        },
      },
      CreateRoomRequest: {
        type: 'object',
        required: ['roomNumber', 'type', 'monthlyPrice'],
        properties: {
          roomNumber: { type: 'string', example: 'C-301' },
          type: { type: 'string', example: 'Deluxe' },
          monthlyPrice: { type: 'integer', minimum: 1, example: 2000000 },
        },
      },
      UpdateRoomStatusRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['AVAILABLE', 'MAINTENANCE'],
            example: 'MAINTENANCE',
          },
        },
      },
      CreateLeaseRequest: {
        type: 'object',
        required: ['userId', 'roomId', 'startDate', 'dueDateDay'],
        properties: {
          userId: { type: 'integer', minimum: 1, example: 2 },
          roomId: { type: 'integer', minimum: 1, example: 4 },
          startDate: { type: 'string', format: 'date-time', example: '2026-01-01T00:00:00.000Z' },
          dueDateDay: { type: 'integer', minimum: 1, maximum: 31, example: 10 },
        },
      },
      SimulateBillingRequest: {
        type: 'object',
        properties: {
          simulateDaysForward: {
            type: 'integer',
            minimum: 0,
            maximum: 3650,
            default: 0,
            example: 5,
          },
        },
      },
      PaymentWebhookRequest: {
        type: 'object',
        required: ['invoiceId', 'idempotencyKey', 'paidAmount'],
        properties: {
          invoiceId: { type: 'integer', minimum: 1, example: 2 },
          idempotencyKey: { type: 'string', example: 'pay-inv-2-20260110-001' },
          paidAmount: { type: 'number', minimum: 1, example: 1500000 },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Cek kesehatan server API',
        responses: {
          '200': {
            description: 'Server berjalan normal',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Server is healthy',
                  data: { status: 'ok', timestamp: '2026-01-01T00:00:00.000Z' },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login pengguna (Owner / Tenant)',
        description: 'Mengembalikan JWT token (masa berlaku 1 hari) dan profil pengguna.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
              example: {
                email: 'owner@kostflow.id',
                password: 'demo123',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Login berhasil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Login berhasil',
                  data: {
                    token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
                    user: {
                      id: 1,
                      name: 'Owner KostFlow',
                      email: 'owner@kostflow.id',
                      role: 'OWNER',
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Validasi input gagal',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '401': {
            description: 'Email atau password salah',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Ambil profil pengguna yang sedang login',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Profil user berhasil diambil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Profil user berhasil diambil',
                  data: {
                    user: {
                      id: 1,
                      name: 'Owner KostFlow',
                      email: 'owner@kostflow.id',
                      role: 'OWNER',
                      createdAt: '2026-01-01T00:00:00.000Z',
                    },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Token tidak ada atau tidak valid',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/users/tenants': {
      get: {
        tags: ['Users'],
        summary: 'Ambil daftar semua penyewa (OWNER only)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Daftar tenant berhasil diambil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Daftar tenant berhasil diambil',
                  data: {
                    tenants: [
                      {
                        id: 2,
                        name: 'Budi Santoso',
                        email: 'budi@kostflow.id',
                        role: 'TENANT',
                        createdAt: '2026-01-01T00:00:00.000Z',
                      },
                    ],
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
        },
      },
      post: {
        tags: ['Users'],
        summary: 'Tambah penyewa (Tenant) baru (OWNER only)',
        description:
          'Membuat akun penyewa baru. Role dipaksa menjadi TENANT di sisi server dan password di-hash menggunakan bcryptjs.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateTenantRequest' },
              example: {
                name: 'Dewi Lestari',
                email: 'dewi@kostflow.id',
                password: 'demo123',
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Tenant berhasil ditambahkan',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Tenant berhasil ditambahkan',
                  data: {
                    tenant: {
                      id: 5,
                      name: 'Dewi Lestari',
                      email: 'dewi@kostflow.id',
                      role: 'TENANT',
                      createdAt: '2026-01-01T00:00:00.000Z',
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Validasi gagal',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
          '409': {
            description: 'Email sudah terdaftar',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ErrorResponse' },
              },
            },
          },
        },
      },
    },
    '/api/rooms': {
      get: {
        tags: ['Rooms'],
        summary: 'Ambil semua kamar beserta penyewa aktif & ringkasan status',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Daftar kamar berhasil diambil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Daftar kamar berhasil diambil',
                  data: {
                    rooms: [
                      {
                        id: 1,
                        roomNumber: 'A-101',
                        type: 'Standard',
                        monthlyPrice: 1500000,
                        status: 'OCCUPIED',
                        activeLease: {
                          id: 1,
                          userId: 2,
                          startDate: '2025-11-01T00:00:00.000Z',
                          dueDateDay: 5,
                          isActive: true,
                          user: {
                            id: 2,
                            name: 'Budi Santoso',
                            email: 'budi@kostflow.id',
                            role: 'TENANT',
                          },
                        },
                        activeTenant: {
                          id: 2,
                          name: 'Budi Santoso',
                          email: 'budi@kostflow.id',
                          role: 'TENANT',
                        },
                      },
                    ],
                    summary: {
                      total: 6,
                      available: 2,
                      occupied: 4,
                      maintenance: 0,
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Rooms'],
        summary: 'Tambah kamar kost baru (OWNER only)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateRoomRequest' },
              example: {
                roomNumber: 'C-301',
                type: 'Deluxe',
                monthlyPrice: 2000000,
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Kamar berhasil ditambahkan',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Kamar berhasil ditambahkan',
                  data: {
                    room: {
                      id: 7,
                      roomNumber: 'C-301',
                      type: 'Deluxe',
                      monthlyPrice: 2000000,
                      status: 'AVAILABLE',
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Validasi gagal' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
          '409': { description: 'Nomor kamar sudah terdaftar' },
        },
      },
    },
    '/api/rooms/{id}/status': {
      patch: {
        tags: ['Rooms'],
        summary: 'Ubah status kamar ke AVAILABLE atau MAINTENANCE (OWNER only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
            description: 'ID kamar',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateRoomStatusRequest' },
              example: {
                status: 'MAINTENANCE',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Status kamar berhasil diperbarui',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Status kamar berhasil diperbarui',
                  data: {
                    room: {
                      id: 4,
                      roomNumber: 'A-104',
                      type: 'Standard',
                      monthlyPrice: 1500000,
                      status: 'MAINTENANCE',
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Validasi gagal' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
          '404': { description: 'Kamar tidak ditemukan' },
          '409': { description: 'Kamar masih memiliki sewa aktif' },
        },
      },
    },
    '/api/leases': {
      get: {
        tags: ['Leases'],
        summary: 'Ambil daftar sewa aktif (OWNER: semua; TENANT: milik sendiri)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Daftar sewa berhasil diambil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Daftar sewa berhasil diambil',
                  data: {
                    leases: [
                      {
                        id: 1,
                        userId: 2,
                        roomId: 1,
                        startDate: '2025-11-01T00:00:00.000Z',
                        dueDateDay: 5,
                        isActive: true,
                      },
                    ],
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Leases'],
        summary: 'Buat kontrak sewa baru secara atomik (OWNER only)',
        description:
          'Mengubah status kamar dari AVAILABLE ke OCCUPIED, membuat record Lease, dan menerbitkan Invoice UNPAID bulan pertama dalam satu transaksi Prisma.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateLeaseRequest' },
              example: {
                userId: 2,
                roomId: 4,
                startDate: '2026-01-01T00:00:00.000Z',
                dueDateDay: 10,
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Sewa berhasil dibuat dan tagihan bulan pertama diterbitkan',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Sewa berhasil dibuat dan tagihan bulan pertama diterbitkan',
                  data: {
                    lease: {
                      id: 5,
                      userId: 2,
                      roomId: 4,
                      startDate: '2026-01-01T00:00:00.000Z',
                      dueDateDay: 10,
                      isActive: true,
                    },
                    invoice: {
                      id: 6,
                      leaseId: 5,
                      periodMonth: '2026-01',
                      amount: 1500000,
                      lateFee: 0,
                      status: 'UNPAID',
                      dueDate: '2026-01-10T00:00:00.000Z',
                      paidAt: null,
                      paymentIdempotencyKey: null,
                    },
                  },
                },
              },
            },
          },
          '400': { description: 'Validasi gagal atau user bukan TENANT' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
          '404': { description: 'Penyewa atau kamar tidak ditemukan' },
          '409': { description: 'Kamar sudah terisi atau tidak tersedia (anti double-booking)' },
        },
      },
    },
    '/api/leases/{id}/terminate': {
      patch: {
        tags: ['Leases'],
        summary: 'Akhiri kontrak sewa aktif & kembalikan kamar ke AVAILABLE (OWNER only)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'integer', minimum: 1 },
            description: 'ID sewa',
          },
        ],
        responses: {
          '200': {
            description: 'Sewa berhasil diakhiri',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Sewa berhasil diakhiri dan status kamar dikembalikan menjadi AVAILABLE',
                  data: {
                    lease: {
                      id: 5,
                      userId: 2,
                      roomId: 4,
                      isActive: false,
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
          '404': { description: 'Data sewa tidak ditemukan' },
          '409': { description: 'Sewa sudah tidak aktif' },
        },
      },
    },
    '/api/invoices': {
      get: {
        tags: ['Invoices'],
        summary: 'Ambil daftar tagihan (OWNER: semua + summary keuangan; TENANT: milik sendiri)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Daftar tagihan berhasil diambil',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Daftar tagihan berhasil diambil',
                  data: {
                    invoices: [
                      {
                        id: 1,
                        leaseId: 1,
                        periodMonth: '2026-01',
                        amount: 1500000,
                        lateFee: 0,
                        status: 'UNPAID',
                        dueDate: '2026-01-10T00:00:00.000Z',
                        paidAt: null,
                        paymentIdempotencyKey: null,
                      },
                    ],
                    summary: {
                      totalRevenue: 3000000,
                      totalOutstanding: 6225000,
                      paidCount: 2,
                      unpaidCount: 1,
                      overdueCount: 2,
                    },
                  },
                },
              },
            },
          },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/invoices/simulate-billing': {
      post: {
        tags: ['Invoices'],
        summary: 'Jalankan simulasi penagihan otomatis & perhitungan denda (OWNER only)',
        description:
          'Memicu pembuatan invoice bulanan untuk semua sewa aktif dan menghitung status OVERDUE beserta denda keterlambatan (Rp10.000/hari) berdasarkan tanggal referensi maju `simulateDaysForward` hari.',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SimulateBillingRequest' },
              example: {
                simulateDaysForward: 5,
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Simulasi penagihan otomatis berhasil dijalankan',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Simulasi penagihan otomatis berhasil dijalankan',
                  data: {
                    generatedInvoicesCount: 1,
                    updatedOverdueCount: 2,
                    referenceDate: '2026-01-15T00:00:00.000Z',
                    simulateDaysForward: 5,
                  },
                },
              },
            },
          },
          '400': { description: 'Validasi gagal' },
          '401': { description: 'Unauthorized' },
          '403': { description: 'Forbidden (hanya OWNER)' },
        },
      },
    },
    '/api/webhooks/payment': {
      post: {
        tags: ['Webhooks'],
        summary: 'Terima callback pembayaran invoice secara idempotent',
        description:
          'Memvalidasi header `x-webhook-signature` terhadap `WEBHOOK_SECRET`. Jika `idempotencyKey` sudah pernah diproses atau invoice sudah PAID, endpoint tetap mengembalikan 200 tanpa mengubah `paidAt`.',
        security: [{ webhookSignature: [] }],
        parameters: [
          {
            name: 'x-webhook-signature',
            in: 'header',
            required: true,
            schema: { type: 'string' },
            example: 'kostflow-webhook-secret-key',
            description: 'Webhook signature secret',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PaymentWebhookRequest' },
              example: {
                invoiceId: 2,
                idempotencyKey: 'pay-inv-2-20260110-001',
                paidAmount: 1500000,
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Pembayaran berhasil diproses atau sudah diproses sebelumnya (idempotent)',
            content: {
              'application/json': {
                example: {
                  success: true,
                  message: 'Pembayaran berhasil diproses',
                  data: {
                    invoice: {
                      id: 2,
                      leaseId: 1,
                      periodMonth: '2026-01',
                      amount: 1500000,
                      lateFee: 0,
                      status: 'PAID',
                      dueDate: '2026-01-10T00:00:00.000Z',
                      paidAt: '2026-01-09T10:00:00.000Z',
                      paymentIdempotencyKey: 'pay-inv-2-20260110-001',
                    },
                    idempotent: false,
                  },
                },
              },
            },
          },
          '400': { description: 'Validasi gagal atau nominal pembayaran kurang dari total tagihan' },
          '401': { description: 'Invalid webhook signature' },
          '404': { description: 'Invoice tidak ditemukan' },
        },
      },
    },
  },
};

export default swaggerDocument;
