import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  DoorClosed,
  ExternalLink,
  Home,
  Loader2,
  LogOut,
  Play,
  Plus,
  Receipt,
  RefreshCw,
  UserPlus,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { AssignLeaseModal } from '../components/AssignLeaseModal';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { CreateTenantModal } from '../components/CreateTenantModal';
import {
  InvoiceStatusBadge,
  RoomStatusBadge,
} from '../components/StatusBadge';
import {
  SWAGGER_URL,
  getInvoicesRequest,
  getRoomsRequest,
  getTenantsRequest,
  simulateBillingRequest,
  simulateWebhookPaymentRequest,
  terminateLeaseRequest,
  updateRoomStatusRequest,
} from '../services/api';
import type {
  Invoice,
  InvoiceStatus,
  InvoiceSummary,
  Room,
  RoomSummary,
  User,
} from '../types';
import {
  extractErrorMessage,
  formatDate,
  formatPeriodMonth,
  formatRupiah,
  generateIdempotencyKey,
} from '../utils/format';

interface OwnerDashboardProps {
  user: User;
  onLogout: () => void;
}

type ActiveTab = 'rooms' | 'invoices';
type InvoiceFilter = 'ALL' | InvoiceStatus;

interface FeedbackNotice {
  type: 'success' | 'error';
  message: string;
}

const DEFAULT_ROOM_SUMMARY: RoomSummary = {
  total: 0,
  available: 0,
  occupied: 0,
  maintenance: 0,
};

const DEFAULT_INVOICE_SUMMARY: InvoiceSummary = {
  totalRevenue: 0,
  totalOutstanding: 0,
  paidCount: 0,
  unpaidCount: 0,
  overdueCount: 0,
};

const SIMULATION_STEP_OPTIONS = [3, 7, 30] as const;
type SimulationStepDays = (typeof SIMULATION_STEP_OPTIONS)[number];
const MAX_SIMULATION_DAYS_OFFSET = 3650;

export function OwnerDashboard({ user, onLogout }: OwnerDashboardProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('rooms');
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilter>('ALL');

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomSummary, setRoomSummary] =
    useState<RoomSummary>(DEFAULT_ROOM_SUMMARY);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceSummary, setInvoiceSummary] = useState<InvoiceSummary>(
    DEFAULT_INVOICE_SUMMARY,
  );
  const [tenants, setTenants] = useState<User[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [simulatingCron, setSimulatingCron] = useState(false);
  const [simulatedDaysOffset, setSimulatedDaysOffset] = useState(0);
  const [stepDays, setStepDays] = useState<SimulationStepDays>(3);
  const [lastSimulatedDate, setLastSimulatedDate] = useState<string | null>(
    null,
  );
  const [payingInvoiceId, setPayingInvoiceId] = useState<number | null>(null);
  const [terminatingLeaseId, setTerminatingLeaseId] = useState<number | null>(
    null,
  );
  const [updatingRoomIds, setUpdatingRoomIds] = useState<
    Record<number, boolean>
  >({});
  const [selectedRoomForLease, setSelectedRoomForLease] =
    useState<Room | null>(null);
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false);
  const [isCreateTenantOpen, setIsCreateTenantOpen] = useState(false);
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);

  const loadDashboardData = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }

    try {
      const [roomsRes, invoicesRes, tenantsRes] = await Promise.all([
        getRoomsRequest(),
        getInvoicesRequest(),
        getTenantsRequest(),
      ]);

      setRooms(roomsRes.data.rooms);
      setRoomSummary(roomsRes.data.summary);
      setInvoices(invoicesRes.data.invoices);
      if (invoicesRes.data.summary) {
        setInvoiceSummary(invoicesRes.data.summary);
      }
      setTenants(tenantsRes.data.tenants);
    } catch (err) {
      setNotice({
        type: 'error',
        message: extractErrorMessage(err, 'Gagal memuat data dashboard owner.'),
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboardData(true);
  }, [loadDashboardData]);

  const nextSimulationOffset = Math.min(
    MAX_SIMULATION_DAYS_OFFSET,
    simulatedDaysOffset + stepDays,
  );

  const handleSimulateCron = async () => {
    const nextOffset = Math.min(
      MAX_SIMULATION_DAYS_OFFSET,
      simulatedDaysOffset + stepDays,
    );
    setSimulatingCron(true);
    setNotice(null);
    try {
      const res = await simulateBillingRequest(nextOffset);
      const {
        generatedInvoicesCount,
        updatedOverdueCount,
        referenceDate,
        simulateDaysForward,
      } = res.data;
      setSimulatedDaysOffset(nextOffset);
      setLastSimulatedDate(referenceDate);
      setNotice({
        type: 'success',
        message: `Simulasi cron (+${simulateDaysForward} hari, tanggal referensi ${formatDate(referenceDate)}) selesai: ${generatedInvoicesCount} tagihan baru diterbitkan, ${updatedOverdueCount} tagihan diperbarui status/denda keterlambatannya.`,
      });
      await loadDashboardData(false);
    } catch (err) {
      setNotice({
        type: 'error',
        message: extractErrorMessage(err, 'Gagal menjalankan simulasi cron.'),
      });
    } finally {
      setSimulatingCron(false);
    }
  };

  const handleSimulateWebhookPayment = async (invoice: Invoice) => {
    const totalAmount = invoice.amount + invoice.lateFee;
    setPayingInvoiceId(invoice.id);
    setNotice(null);
    try {
      const res = await simulateWebhookPaymentRequest({
        invoiceId: invoice.id,
        paidAmount: totalAmount,
        idempotencyKey: generateIdempotencyKey(invoice.id),
      });
      setNotice({
        type: 'success',
        message:
          res.message ||
          `Pembayaran tagihan #${invoice.id} sebesar ${formatRupiah(totalAmount)} berhasil diproses via webhook.`,
      });
      await loadDashboardData(false);
    } catch (err) {
      setNotice({
        type: 'error',
        message: extractErrorMessage(
          err,
          'Gagal mensimulasikan webhook pembayaran.',
        ),
      });
    } finally {
      setPayingInvoiceId(null);
    }
  };

  const handleTerminateLease = async (room: Room) => {
    if (!room.activeLease) {
      return;
    }
    setTerminatingLeaseId(room.activeLease.id);
    setNotice(null);
    try {
      const res = await terminateLeaseRequest(room.activeLease.id);
      setNotice({
        type: 'success',
        message:
          res.message ||
          `Sewa kamar ${room.roomNumber} berhasil diakhiri.`,
      });
      await loadDashboardData(false);
    } catch (err) {
      setNotice({
        type: 'error',
        message: extractErrorMessage(err, 'Gagal mengakhiri sewa kamar.'),
      });
    } finally {
      setTerminatingLeaseId(null);
    }
  };

  const handleUpdateRoomStatus = async (
    room: Room,
    nextStatus: 'AVAILABLE' | 'MAINTENANCE',
  ) => {
    if (updatingRoomIds[room.id]) {
      return;
    }
    setUpdatingRoomIds((prev) => ({ ...prev, [room.id]: true }));
    setNotice(null);
    try {
      const res = await updateRoomStatusRequest(room.id, nextStatus);
      setNotice({
        type: 'success',
        message:
          res.message ||
          (nextStatus === 'MAINTENANCE'
            ? `Kamar ${room.roomNumber} ditandai dalam perbaikan.`
            : `Kamar ${room.roomNumber} kembali tersedia.`),
      });
      await loadDashboardData(false);
    } catch (err) {
      setNotice({
        type: 'error',
        message: extractErrorMessage(err, 'Gagal memperbarui status kamar.'),
      });
    } finally {
      setUpdatingRoomIds((prev) => {
        const next = { ...prev };
        delete next[room.id];
        return next;
      });
    }
  };

  const filteredInvoices =
    invoiceFilter === 'ALL'
      ? invoices
      : invoices.filter((invoice) => invoice.status === invoiceFilter);

  const occupancyPercent =
    roomSummary.total > 0
      ? Math.round((roomSummary.occupied / roomSummary.total) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  KostFlow
                </span>
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-600/20 ring-inset">
                  Owner
                </span>
              </div>
              <p className="text-xs text-slate-500">{user.name}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-indigo-200 bg-white shadow-xs">
              <label htmlFor="simulate-step-days" className="sr-only">
                Langkah hari simulasi cron
              </label>
              <select
                id="simulate-step-days"
                value={stepDays}
                onChange={(e) =>
                  setStepDays(Number(e.target.value) as SimulationStepDays)
                }
                disabled={simulatingCron || loading}
                aria-label="Langkah hari simulasi cron"
                className="cursor-pointer border-r border-indigo-200 bg-indigo-50/60 px-2.5 py-2 text-xs font-semibold text-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none focus-visible:ring-inset disabled:opacity-60 sm:text-sm"
              >
                {SIMULATION_STEP_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    +{days} Hari
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleSimulateCron()}
                disabled={simulatingCron || loading}
                title={
                  lastSimulatedDate
                    ? `Tanggal simulasi aktif: ${formatDate(lastSimulatedDate)} (+${simulatedDaysOffset} hari)`
                    : `Jalankan simulasi cron maju ${nextSimulationOffset} hari`
                }
                className="inline-flex items-center gap-1.5 bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-300 focus-visible:outline-none focus-visible:ring-inset disabled:opacity-60 sm:text-sm"
              >
                {simulatingCron ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>
                  {simulatedDaysOffset > 0
                    ? `Simulasi Cron (+${nextSimulationOffset} Hari)`
                    : `Jalankan Simulasi Cron (+${stepDays} Hari)`}
                </span>
              </button>
            </div>

            {simulatedDaysOffset > 0 && lastSimulatedDate && (
              <span
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-medium text-indigo-700"
                title={`Akumulasi simulasi aktif: +${simulatedDaysOffset} hari`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                +{simulatedDaysOffset}h &middot; {formatDate(lastSimulatedDate)}
              </span>
            )}

            <a
              href={SWAGGER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
            >
              <ExternalLink className="h-4 w-4 text-slate-500" />
              API Docs (Swagger)
            </a>

            <button
              type="button"
              onClick={() => void loadDashboardData(false)}
              disabled={refreshing || loading}
              aria-label="Muat ulang data"
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200 sm:text-sm"
            >
              <LogOut className="h-4 w-4" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Feedback Banner */}
        {notice && (
          <div
            role="status"
            className={`mb-6 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              notice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Tutup notifikasi"
              className="rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 4 Summary Cards */}
        <section
          aria-label="Ringkasan properti"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Total Kamar
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <Home className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">
              {loading ? '—' : roomSummary.total}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {roomSummary.available} tersedia &middot;{' '}
              {roomSummary.maintenance} perbaikan
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Kamar Terisi
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <BedDouble className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold text-slate-900">
              {loading ? '—' : roomSummary.occupied}
            </p>
            <p className="mt-1 text-xs text-indigo-600">
              Okupansi {occupancyPercent}% dari total kamar
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Total Pemasukan
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold text-emerald-700">
              {loading ? '—' : formatRupiah(invoiceSummary.totalRevenue)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {invoiceSummary.paidCount} tagihan lunas
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Total Tunggakan
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold text-rose-700">
              {loading ? '—' : formatRupiah(invoiceSummary.totalOutstanding)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {invoiceSummary.unpaidCount} belum lunas &middot;{' '}
              {invoiceSummary.overdueCount} terlambat
            </p>
          </div>
        </section>

        {/* Tabs & Table Container */}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 pt-4">
            <div className="flex items-center gap-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'rooms'}
                onClick={() => setActiveTab('rooms')}
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold ${
                  activeTab === 'rooms'
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Home className="h-4 w-4" />
                Daftar Kamar
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {rooms.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'invoices'}
                onClick={() => setActiveTab('invoices')}
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold ${
                  activeTab === 'invoices'
                    ? 'border-indigo-600 text-indigo-600'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Receipt className="h-4 w-4" />
                Daftar Tagihan
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {invoices.length}
                </span>
              </button>
            </div>

            {activeTab === 'rooms' ? (
              <div className="flex flex-wrap items-center gap-2 pb-3">
                <button
                  type="button"
                  onClick={() => setIsCreateTenantOpen(true)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5 text-slate-500" />
                  Tambah Tenant
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreateRoomOpen(true)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Kamar
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pb-3">
                {(
                  [
                    { key: 'ALL', label: 'Semua' },
                    { key: 'UNPAID', label: 'Belum Lunas' },
                    { key: 'OVERDUE', label: 'Terlambat' },
                    { key: 'PAID', label: 'Lunas' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setInvoiceFilter(item.key)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      invoiceFilter === item.key
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              Memuat data...
            </div>
          ) : activeTab === 'rooms' ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3.5">Nomor Kamar</th>
                    <th className="px-5 py-3.5">Tipe</th>
                    <th className="px-5 py-3.5">Harga / Bulan</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5">Penghuni Aktif</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rooms.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-5 py-12 text-center text-sm text-slate-500"
                      >
                        Belum ada data kamar.
                      </td>
                    </tr>
                  ) : (
                    rooms.map((room) => {
                      const isUpdatingStatus = Boolean(
                        updatingRoomIds[room.id],
                      );

                      return (
                        <tr key={room.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4 font-semibold text-slate-900">
                            Kamar {room.roomNumber}
                          </td>
                          <td className="px-5 py-4 text-slate-600">
                            {room.type}
                          </td>
                          <td className="px-5 py-4 font-medium text-slate-900">
                            {formatRupiah(room.monthlyPrice)}
                          </td>
                          <td className="px-5 py-4">
                            <RoomStatusBadge status={room.status} />
                          </td>
                          <td className="px-5 py-4">
                            {room.activeTenant && room.activeLease ? (
                              <div>
                                <p className="font-medium text-slate-900">
                                  {room.activeTenant.name}
                                </p>
                                <p className="text-xs text-slate-500">
                                  Jatuh tempo tgl {room.activeLease.dueDateDay}{' '}
                                  / bulan
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Kosong
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4 text-right">
                            {room.status === 'AVAILABLE' ? (
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={isUpdatingStatus}
                                  onClick={() =>
                                    void handleUpdateRoomStatus(
                                      room,
                                      'MAINTENANCE',
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  {isUpdatingStatus ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Wrench className="h-3.5 w-3.5" />
                                  )}
                                  Set Perbaikan
                                </button>
                                <button
                                  type="button"
                                  disabled={isUpdatingStatus}
                                  onClick={() => setSelectedRoomForLease(room)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Sewakan Kamar
                                </button>
                              </div>
                            ) : room.status === 'MAINTENANCE' ? (
                              <button
                                type="button"
                                disabled={isUpdatingStatus}
                                onClick={() =>
                                  void handleUpdateRoomStatus(room, 'AVAILABLE')
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                {isUpdatingStatus ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                )}
                                Selesai Perbaikan
                              </button>
                            ) : room.status === 'OCCUPIED' &&
                              room.activeLease ? (
                              <button
                                type="button"
                                disabled={
                                  terminatingLeaseId === room.activeLease.id
                                }
                                onClick={() => void handleTerminateLease(room)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {terminatingLeaseId === room.activeLease.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <DoorClosed className="h-3.5 w-3.5" />
                                )}
                                Akhiri Sewa
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3.5">Periode</th>
                    <th className="px-5 py-3.5">Kamar &amp; Penghuni</th>
                    <th className="px-5 py-3.5">Jatuh Tempo</th>
                    <th className="px-5 py-3.5">Tagihan</th>
                    <th className="px-5 py-3.5">Denda</th>
                    <th className="px-5 py-3.5">Total</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-12 text-center text-sm text-slate-500"
                      >
                        Tidak ada tagihan untuk filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((invoice) => {
                      const totalAmount = invoice.amount + invoice.lateFee;
                      const isUnpaid = invoice.status !== 'PAID';
                      const isPaying = payingInvoiceId === invoice.id;

                      return (
                        <tr key={invoice.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-slate-900">
                              {formatPeriodMonth(invoice.periodMonth)}
                            </p>
                            <p className="text-xs text-slate-400">
                              INV-{invoice.id}
                            </p>
                          </td>
                          <td className="px-5 py-4">
                            <p className="font-medium text-slate-900">
                              {invoice.lease?.room
                                ? `Kamar ${invoice.lease.room.roomNumber}`
                                : `Lease #${invoice.leaseId}`}
                            </p>
                            <p className="text-xs text-slate-500">
                              {invoice.lease?.user?.name ?? '-'}
                            </p>
                          </td>
                          <td className="px-5 py-4 text-slate-600">
                            {formatDate(invoice.dueDate)}
                          </td>
                          <td className="px-5 py-4 text-slate-700">
                            {formatRupiah(invoice.amount)}
                          </td>
                          <td className="px-5 py-4">
                            <span
                              className={
                                invoice.lateFee > 0
                                  ? 'font-medium text-rose-600'
                                  : 'text-slate-400'
                              }
                            >
                              {formatRupiah(invoice.lateFee)}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-semibold text-slate-900">
                            {formatRupiah(totalAmount)}
                          </td>
                          <td className="px-5 py-4">
                            <InvoiceStatusBadge status={invoice.status} />
                          </td>
                          <td className="px-5 py-4 text-right">
                            {isUnpaid ? (
                              <button
                                type="button"
                                disabled={isPaying}
                                onClick={() =>
                                  void handleSimulateWebhookPayment(invoice)
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                              >
                                {isPaying ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <CreditCard className="h-3.5 w-3.5" />
                                )}
                                Simulasi Webhook Bayar
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Dibayar {formatDate(invoice.paidAt)}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <AssignLeaseModal
        room={selectedRoomForLease}
        tenants={tenants}
        onClose={() => setSelectedRoomForLease(null)}
        onSuccess={async (message) => {
          setNotice({ type: 'success', message });
          await loadDashboardData(false);
        }}
      />

      <CreateRoomModal
        open={isCreateRoomOpen}
        onClose={() => setIsCreateRoomOpen(false)}
        onSuccess={async (message) => {
          setNotice({ type: 'success', message });
          await loadDashboardData(false);
        }}
      />

      <CreateTenantModal
        open={isCreateTenantOpen}
        onClose={() => setIsCreateTenantOpen(false)}
        onSuccess={async (message) => {
          setNotice({ type: 'success', message });
          await loadDashboardData(false);
        }}
      />
    </div>
  );
}
