import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  Building2,
  CalendarClock,
  CheckCircle2,
  Loader2,
  LogOut,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { InvoiceStatusBadge } from '../components/StatusBadge';
import { getInvoicesRequest, getLeasesRequest } from '../services/api';
import type { Invoice, Lease, User } from '../types';
import {
  extractErrorMessage,
  formatDate,
  formatPeriodMonth,
  formatRupiah,
} from '../utils/format';

interface TenantDashboardProps {
  user: User;
  onLogout: () => void;
}

export function TenantDashboard({ user, onLogout }: TenantDashboardProps) {
  const [leases, setLeases] = useState<Lease[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTenantData = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);

    try {
      const [leasesRes, invoicesRes] = await Promise.all([
        getLeasesRequest(),
        getInvoicesRequest(),
      ]);
      setLeases(leasesRes.data.leases);
      setInvoices(invoicesRes.data.invoices);
    } catch (err) {
      setError(
        extractErrorMessage(err, 'Gagal memuat informasi kamar dan tagihan.'),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTenantData(true);
  }, [loadTenantData]);

  const activeLease = leases[0] ?? null;

  const unpaidInvoices = invoices.filter((inv) => inv.status !== 'PAID');
  const totalUnpaidAmount = unpaidInvoices.reduce(
    (sum, inv) => sum + inv.amount + inv.lateFee,
    0,
  );
  const totalLateFee = unpaidInvoices.reduce(
    (sum, inv) => sum + inv.lateFee,
    0,
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  KostFlow
                </span>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-600/20 ring-inset">
                  Penghuni
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {user.name} &middot; {user.email}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTenantData(false)}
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

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Memuat informasi sewa...
          </div>
        ) : (
          <div className="space-y-6">
            {/* Active Room & Billing Cycle Info Card */}
            <section
              aria-label="Informasi kamar aktif"
              className="grid grid-cols-1 gap-4 md:grid-cols-3"
            >
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs md:col-span-2">
                <div className="flex items-center justify-between">
                  <h1 className="text-sm font-semibold text-slate-500 uppercase">
                    Kamar yang Sedang Disewa
                  </h1>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <BedDouble className="h-5 w-5" />
                  </div>
                </div>

                {activeLease && activeLease.room ? (
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-slate-500">Nomor &amp; Tipe</p>
                      <p className="mt-1 text-xl font-bold text-slate-900">
                        Kamar {activeLease.room.roomNumber}
                      </p>
                      <p className="text-xs font-medium text-slate-600">
                        {activeLease.room.type}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Tarif Bulanan</p>
                      <p className="mt-1 text-xl font-bold text-emerald-700">
                        {formatRupiah(activeLease.room.monthlyPrice)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Mulai {formatDate(activeLease.startDate)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">
                        Jatuh Tempo Bulanan
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-xl font-bold text-indigo-700">
                        <CalendarClock className="h-5 w-5 text-indigo-500" />
                        Tanggal {activeLease.dueDateDay}
                      </div>
                      <p className="text-xs text-slate-500">
                        Setiap bulan (denda Rp 10.000/hari)
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                    Saat ini Anda belum memiliki sewa kamar aktif. Hubungi
                    pemilik kost untuk penetapan kamar.
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <span className="text-xs font-semibold text-slate-500 uppercase">
                  Tagihan Belum Lunas
                </span>
                <p
                  className={`mt-3 text-2xl font-bold ${
                    totalUnpaidAmount > 0
                      ? 'text-rose-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatRupiah(totalUnpaidAmount)}
                </p>
                {unpaidInvoices.length > 0 ? (
                  <div className="mt-2 space-y-1 text-xs text-slate-600">
                    <p>{unpaidInvoices.length} tagihan menunggu pembayaran</p>
                    {totalLateFee > 0 && (
                      <p className="font-medium text-rose-600">
                        Termasuk denda: {formatRupiah(totalLateFee)}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Semua tagihan sudah lunas
                  </p>
                )}
              </div>
            </section>

            {/* Personal Invoice History Table */}
            <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-slate-500" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Riwayat Tagihan Pribadi
                  </h2>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {invoices.length} tagihan
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                    <tr>
                      <th className="px-6 py-3.5">Periode</th>
                      <th className="px-6 py-3.5">Kamar</th>
                      <th className="px-6 py-3.5">Jatuh Tempo</th>
                      <th className="px-6 py-3.5">Tagihan Pokok</th>
                      <th className="px-6 py-3.5">Rincian Denda</th>
                      <th className="px-6 py-3.5">Total Tagihan</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="px-6 py-3.5">Tanggal Bayar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {invoices.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-6 py-12 text-center text-sm text-slate-500"
                        >
                          Belum ada riwayat tagihan.
                        </td>
                      </tr>
                    ) : (
                      invoices.map((invoice) => {
                        const totalAmount = invoice.amount + invoice.lateFee;
                        const lateDays =
                          invoice.lateFee > 0
                            ? Math.round(invoice.lateFee / 10000)
                            : 0;

                        return (
                          <tr key={invoice.id} className="hover:bg-slate-50/70">
                            <td className="px-6 py-4 font-semibold text-slate-900">
                              {formatPeriodMonth(invoice.periodMonth)}
                            </td>
                            <td className="px-6 py-4 text-slate-600">
                              {invoice.lease?.room
                                ? `Kamar ${invoice.lease.room.roomNumber}`
                                : '-'}
                            </td>
                            <td className="px-6 py-4 text-slate-600">
                              {formatDate(invoice.dueDate)}
                            </td>
                            <td className="px-6 py-4 text-slate-700">
                              {formatRupiah(invoice.amount)}
                            </td>
                            <td className="px-6 py-4">
                              {invoice.lateFee > 0 ? (
                                <div>
                                  <span className="font-medium text-rose-600">
                                    {formatRupiah(invoice.lateFee)}
                                  </span>
                                  <p className="text-xs text-rose-500">
                                    Terlambat {lateDays} hari
                                  </p>
                                </div>
                              ) : (
                                <span className="text-slate-400">Rp 0</span>
                              )}
                            </td>
                            <td className="px-6 py-4 font-semibold text-slate-900">
                              {formatRupiah(totalAmount)}
                            </td>
                            <td className="px-6 py-4">
                              <InvoiceStatusBadge status={invoice.status} />
                            </td>
                            <td className="px-6 py-4 text-xs text-slate-500">
                              {invoice.paidAt ? formatDate(invoice.paidAt) : '-'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
