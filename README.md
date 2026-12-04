# KostFlow — Sistem Manajemen Kost & Penagihan Otomatis

**KostFlow** adalah aplikasi full-stack manajemen properti kost dan otomatisasi penagihan sewa bulanan berbasis TypeScript Monorepo (`backend/` dan `frontend/`).

Pemilik kost skala kecil hingga menengah sering menghadapi kendala operasional klasik: pencatatan ketersediaan kamar secara manual yang rawan bentrok (*double-booking*), keterlambatan pembuatan tagihan bulanan, perhitungan denda keterlambatan yang tidak konsisten, serta risiko duplikasi pelunasan saat integrasi pembayaran (*webhook retry*). KostFlow menyelesaikan permasalahan tersebut dengan arsitektur backend yang transaksional, idempoten, terotomatisasi, dan siap migrasi ke database production PostgreSQL.

---

## Tech Stack

| Layer | Teknologi |
| :--- | :--- |
| **Backend** | Node.js, Express 5, TypeScript, Prisma ORM (SQLite dev / PostgreSQL prod), Zod, bcryptjs, JSON Web Token (JWT), node-cron, Swagger UI Express |
| **Testing** | Vitest, Supertest |
| **Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS v4, Lucide React, Axios |

---

## Fitur Utama

### Backend
- **Autentikasi JWT & Role-Based Access Control (RBAC)**
  Autentikasi berbasis Bearer Token JWT dengan hashing password `bcryptjs` dan pemisahan hak akses ketat antara peran `OWNER` (manajemen kamar, penyewa, kontrak sewa, simulasi billing, dan laporan keuangan) dan `TENANT` (hanya melihat kontrak aktif dan tagihan pribadi).
- **Prisma Atomic Transaction (Anti Race Condition)**
  Pembuatan kontrak sewa (`POST /api/leases`) dan terminasi sewa (`PATCH /api/leases/:id/terminate`) dibungkus dalam `prisma.$transaction` menggunakan conditional `updateMany` (`status: 'AVAILABLE'`). Mekanisme ini mencegah *race condition* atau *double-booking* ketika dua permintaan booking masuk bersamaan untuk kamar yang sama, sekaligus menerbitkan tagihan bulan pertama secara atomik.
- **Idempotent Payment Webhook**
  Endpoint `POST /api/webhooks/payment` memvalidasi header `x-webhook-signature` menggunakan `crypto.timingSafeEqual` terhadap `WEBHOOK_SECRET`, mengecek kecocokan nominal pembayaran, serta memanfaatkan kolom unik `paymentIdempotencyKey` dan conditional update di dalam transaksi database. Pengiriman ulang (*retry*) webhook tidak akan menggandakan pelunasan atau mengubah timestamp `paidAt`. Untuk kebutuhan demo lokal, pelunasan dipicu melalui simulasi webhook internal tanpa koneksi ke *payment gateway* pihak ketiga.
- **Automated Cron Billing & Late Fee Engine**
  Cron job harian (`node-cron`, jadwal `0 0 * * *`) secara otomatis menerbitkan tagihan bulanan untuk setiap kontrak aktif (`isActive = true`) dengan constraint unik `(leaseId, periodMonth)`, menandai tagihan melewati jatuh tempo sebagai `OVERDUE`, dan menghitung denda keterlambatan sebesar **Rp10.000/hari** berbasis UTC. Tersedia pula endpoint `POST /api/invoices/simulate-billing` bagi `OWNER` untuk simulasi *time-travel* penagihan secara instan.
- **Dokumentasi OpenAPI 3.0 (Swagger UI)**
  Dokumentasi API interaktif lengkap dengan skema request/response serta konfigurasi autentikasi `BearerAuth` dan `WebhookSignature` tersedia di `/api-docs`.
- **Integration Testing Terisolasi (Vitest + Supertest)**
  Definisi Express (`backend/src/app.ts`) dipisahkan dari server listener & cron scheduler (`backend/src/server.ts`) sehingga seluruh alur bisnis—termasuk pengujian RBAC, concurrency race condition, idempotency webhook, dan simulasi billing—dapat diuji secara deterministik menggunakan Vitest + Supertest tanpa konflik port.

### Frontend
- **Owner Dashboard:** Ringkasan okupansi & keuangan (pemasukan/tunggakan), tambah unit kamar baru, ubah status kamar (`AVAILABLE` ↔ `MAINTENANCE`), tambah akun penyewa baru, buat & akhiri kontrak sewa, simulasi cron penagihan (*time-travel* bertahap), serta simulasi webhook pelunasan tagihan.
- **Tenant Dashboard:** Portal mandiri (*read-only*) bagi penyewa untuk memantau detail kamar, kontrak sewa aktif, riwayat tagihan, jatuh tempo, denda keterlambatan, dan status pembayaran miliknya sendiri.

---

## Entity Relationship Diagram (ERD)

Skema relasi database di bawah ini mengacu langsung pada [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma):

```mermaid
erDiagram
    User ||--o{ Lease : "menyewa"
    Room ||--o{ Lease : "disewakan_dalam"
    Lease ||--o{ Invoice : "menghasilkan"

    User {
        Int id PK
        String name
        String email UK
        String password
        String role "OWNER | TENANT (default: TENANT)"
        DateTime createdAt
    }

    Room {
        Int id PK
        String roomNumber UK
        String type
        Int monthlyPrice
        String status "AVAILABLE | OCCUPIED | MAINTENANCE"
    }

    Lease {
        Int id PK
        Int userId FK
        Int roomId FK
        DateTime startDate
        Int dueDateDay
        Boolean isActive "default: true"
    }

    Invoice {
        Int id PK
        Int leaseId FK
        String periodMonth "YYYY-MM (unique with leaseId)"
        Int amount
        Int lateFee "default: 0"
        String status "UNPAID | PAID | OVERDUE"
        DateTime dueDate
        DateTime paidAt "nullable"
        String paymentIdempotencyKey UK "nullable"
    }