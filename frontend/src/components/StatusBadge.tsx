import type { InvoiceStatus, RoomStatus } from '../types';

const ROOM_STATUS_STYLES: Record<RoomStatus, { label: string; className: string }> = {
  AVAILABLE: {
    label: 'AVAILABLE',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  OCCUPIED: {
    label: 'OCCUPIED',
    className: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  },
  MAINTENANCE: {
    label: 'MAINTENANCE',
    className: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  },
};

const INVOICE_STATUS_STYLES: Record<
  InvoiceStatus,
  { label: string; className: string }
> = {
  PAID: {
    label: 'Lunas',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  UNPAID: {
    label: 'Belum Lunas',
    className: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  },
  OVERDUE: {
    label: 'Terlambat',
    className: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  },
};

export function RoomStatusBadge({ status }: { status: RoomStatus }) {
  const config = ROOM_STATUS_STYLES[status] ?? {
    label: status,
    className: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${config.className}`}
    >
      {config.label}
    </span>
  );
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  const config = INVOICE_STATUS_STYLES[status] ?? {
    label: status,
    className: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${config.className}`}
    >
      {config.label}
    </span>
  );
}
