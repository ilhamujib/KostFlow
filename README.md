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
```

> **Catatan Kompatibilitas SQLite:** Tipe kolom status dan peran menggunakan `String` pada level schema Prisma dan divalidasi secara ketat menggunakan **Zod** di layer aplikasi agar tetap kompatibel penuh antara SQLite (development) dan PostgreSQL (production).

---

## Ringkasan Endpoint API

Seluruh response API menggunakan format standar:
- **Sukses:** `{ "success": true, "message": "...", "data": ... }`
- **Error:** `{ "success": false, "message": "...", "errors": ... }`

| Method | Endpoint | Akses / Autentikasi | Deskripsi |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Memeriksa status kesehatan server API |
| `GET` | `/api-docs` | Public | Membuka dokumentasi interaktif Swagger UI |
| `POST` | `/api/auth/login` | Public | Login menggunakan email & password untuk mendapatkan JWT |
| `GET` | `/api/auth/me` | JWT (`OWNER`, `TENANT`) | Mengambil profil pengguna yang sedang terautentikasi |
| `GET` | `/api/users/tenants` | JWT (`OWNER`) | Mengambil daftar seluruh akun penyewa (`TENANT`) |
| `POST` | `/api/users/tenants` | JWT (`OWNER`) | Menambahkan akun penyewa (`TENANT`) baru |
| `GET` | `/api/rooms` | JWT (`OWNER`, `TENANT`) | Mengambil daftar seluruh kamar kost beserta statusnya |
| `POST` | `/api/rooms` | JWT (`OWNER`) | Menambahkan unit kamar baru |
| `PATCH` | `/api/rooms/:id/status` | JWT (`OWNER`) | Memperbarui status kamar kosong (`AVAILABLE` ↔ `MAINTENANCE`) |
| `GET` | `/api/leases` | JWT (`OWNER`, `TENANT`) | Daftar sewa aktif (`OWNER`: semua sewa, `TENANT`: milik sendiri) |
| `POST` | `/api/leases` | JWT (`OWNER`) | Membuat sewa baru, mengubah kamar ke `OCCUPIED`, dan menerbitkan invoice bulan pertama secara atomik |
| `PATCH` | `/api/leases/:id/terminate` | JWT (`OWNER`) | Mengakhiri sewa aktif dan mengembalikan status kamar ke `AVAILABLE` secara atomik |
| `GET` | `/api/invoices` | JWT (`OWNER`, `TENANT`) | Daftar tagihan (`OWNER`: semua + ringkasan revenue & outstanding, `TENANT`: milik sendiri) |
| `POST` | `/api/invoices/simulate-billing` | JWT (`OWNER`) | Menjalankan billing otomatis secara manual dengan opsi `simulateDaysForward` |
| `POST` | `/api/webhooks/payment` | Header `x-webhook-signature` | Webhook pembayaran idempoten untuk melunasi tagihan |

---

## Akun Demo

Setelah menjalankan script seeding (`npm run seed` di folder `backend/`), akun berikut siap digunakan untuk login:

| Peran | Email | Password | Keterangan |
| :--- | :--- | :--- | :--- |
| **Owner (Pemilik Kost)** | `owner@kostflow.id` | `demo123` | Akses penuh dashboard pemilik: kelola kamar & maintenance, tambah penyewa, kontrak sewa, simulasi billing, simulasi webhook bayar, dan ringkasan keuangan |
| **Tenant (Penyewa)** | `budi@kostflow.id` | `demo123` | Akses portal penyewa (*read-only*): melihat kamar, kontrak aktif, riwayat tagihan, jatuh tempo, denda, dan status pembayaran pribadi |

> Script seed juga menyiapkan akun penyewa tambahan (`siti@kostflow.id` dan `andi@kostflow.id`) dengan password yang sama (`demo123`), 6 unit kamar, 4 kontrak sewa aktif, dan 5 tagihan dengan variasi status `PAID`, `UNPAID`, dan `OVERDUE`.

---

## Panduan Menjalankan Secara Lokal

### Prasyarat
- **Node.js** v20+ dan **npm**

### 1. Menjalankan Backend (`backend/`)

```bash
cd backend

# 1. Install dependencies
npm install

# 2. Salin template environment variables
cp .env.example .env

# 3. Jalankan migrasi database SQLite & generate Prisma Client
npx prisma migrate dev

# 4. Isi data awal (akun demo, kamar, sewa, dan tagihan)
npm run seed

# 5. Jalankan development server (default port 4000)
npm run dev
```

Setelah berjalan:
- **Base API:** `http://localhost:4000/api`
- **Health Check:** `http://localhost:4000/api/health`
- **Swagger UI:** `http://localhost:4000/api-docs`

#### Perintah Tambahan Backend
```bash
# Menjalankan integration tests (Vitest + Supertest)
npm test

# Reset database lokal ke kondisi awal demo (hentikan server backend terlebih dahulu)
npx prisma migrate reset --force --skip-seed && npm run seed

# Kompilasi TypeScript ke folder dist/
npm run build
```

### 2. Menjalankan Frontend (`frontend/`)

Buka terminal baru pada root proyek:

```bash
cd frontend

# 1. Install dependencies
npm install

# 2. Salin template environment variables
cp .env.example .env

# 3. Jalankan Vite development server (default port 5173)
npm run dev
```

Buka browser dan akses `http://localhost:5173`.

#### Perintah Tambahan Frontend
```bash
# Type-check dan build production bundle
npm run build

# Preview hasil build production secara lokal
npm run preview
```

---

## Panduan Migrasi ke PostgreSQL Production

KostFlow menggunakan SQLite secara default untuk kemudahan pengembangan lokal, namun dirancang agar dapat berpindah ke **PostgreSQL** (seperti **Supabase**, **Neon**, atau **Render PostgreSQL**) dengan perubahan minimal.

### 1. Ubah Provider di `backend/prisma/schema.prisma`

Buka [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma) dan ubah blok `datasource db`:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

### 2. Siapkan Environment Variables Production

Konfigurasikan environment variables berikut pada platform hosting backend Anda (Render, Railway, Fly.io, atau VPS) — **jangan pernah commit file `.env` production ke repositori**:

```env
PORT=4000
DATABASE_URL="postgresql://<USER>:<PASSWORD>@<HOST>:5432/<DATABASE>?sslmode=require"
JWT_SECRET="<ganti-dengan-random-secret-minimal-32-karakter>"
WEBHOOK_SECRET="<ganti-dengan-webhook-secret-production>"
```

Contoh format `DATABASE_URL` untuk penyedia PostgreSQL managed:
- **Supabase:** Gunakan *Connection Pooling* URL atau *Direct Connection* URL dari *Project Settings → Database* (tambahkan `?sslmode=require` bila diperlukan; jika memakai PgBouncer transaction pooler, tambahkan `directUrl = env("DIRECT_URL")` pada `datasource db`).
- **Neon:** Salin connection string dari *Neon Console* (sudah menyertakan `?sslmode=require`).
- **Render:** Gunakan *Internal Database URL* (jika backend & DB berada di Render yang sama) atau *External Database URL*.

Untuk **Frontend**, arahkan environment variable pada platform hosting static site (Vercel, Netlify, Cloudflare Pages, atau Render Static Site):

```env
VITE_API_URL="https://api-domain-anda.com/api"
```

> **Keamanan Production:** Pada lingkungan production nyata, webhook pembayaran dipicu langsung dari server payment gateway (Midtrans/Xendit/Stripe) ke backend dengan `WEBHOOK_SECRET` yang hanya disimpan di sisi server—hindari mengekspos secret production di client bundle (`VITE_WEBHOOK_SECRET` hanya ditujukan untuk tombol simulasi demo lokal).

### 3. Buat Migrasi PostgreSQL & Deploy

Karena file migrasi lokal dibuat menggunakan dialek SQLite, buat ulang baseline migrasi untuk PostgreSQL sebelum deploy pertama kali:

```bash
cd backend

# Hapus folder migrasi SQLite lama jika ingin membuat migrasi bersih untuk PostgreSQL
rm -rf prisma/migrations

# Generate migrasi awal PostgreSQL (pastikan DATABASE_URL mengarah ke instance PostgreSQL)
npx prisma migrate dev --name init_postgresql
```

Pada pipeline build/deploy production:

```bash
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
node dist/src/server.js
```

Jika ingin mengisi data demo awal pada staging/demo environment:

```bash
npm run seed
```

---

## Struktur Proyek

```text
kostflow/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma      # Definisi model database (User, Room, Lease, Invoice)
│   │   └── seed.ts            # Seeder idempoten akun demo & data transaksi
│   ├── src/
│   │   ├── config/            # Prisma Client & spesifikasi OpenAPI/Swagger
│   │   ├── controllers/       # Handler bisnis Auth, Room, Lease
│   │   ├── jobs/              # Cron job penagihan otomatis harian (node-cron)
│   │   ├── middlewares/       # Autentikasi JWT, RBAC, dan global error handler
│   │   ├── routes/            # Definisi route Express API & webhook
│   │   ├── services/          # Engine penagihan otomatis & perhitungan denda
│   │   ├── app.ts             # Inisialisasi aplikasi Express (testable)
│   │   └── server.ts          # Entry point HTTP server & inisialisasi cron
│   ├── tests/
│   │   └── api.test.ts        # Integration test suite (Vitest + Supertest)
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/                   # Aplikasi React + Vite + Tailwind CSS
│   ├── .env.example
│   └── package.json
└── README.md
```