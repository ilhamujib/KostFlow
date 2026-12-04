import { useEffect, useRef, useState } from 'react';
import { Calendar, DoorOpen, Loader2, UserCheck, X } from 'lucide-react';
import { createLeaseRequest } from '../services/api';
import type { Room, User } from '../types';
import { extractErrorMessage, formatRupiah } from '../utils/format';

interface AssignLeaseModalProps {
  room: Room | null;
  tenants: User[];
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function AssignLeaseModal({
  room,
  tenants,
  onClose,
  onSuccess,
}: AssignLeaseModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedTenantId, setSelectedTenantId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(getTodayDateString);
  const [dueDateDay, setDueDateDay] = useState<string>('5');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (room) {
      setSelectedTenantId(tenants[0] ? String(tenants[0].id) : '');
      setStartDate(getTodayDateString());
      setDueDateDay(String(Math.min(new Date().getDate(), 28)));
      setError(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [room, tenants]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    // Light-dismiss fallback for browsers without native <dialog closedby="any">
    let removePointerListeners: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (event: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };

      let pressedOutside = false;
      const handlePointerDown = (event: PointerEvent) => {
        pressedOutside = isOutside(event);
      };
      const handlePointerUp = (event: PointerEvent) => {
        if (pressedOutside && isOutside(event) && !submitting) {
          dialog.close();
        }
      };

      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
      removePointerListeners = () => {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removePointerListeners?.();
    };
  }, [onClose, submitting]);

  const handleRequestClose = () => {
    if (submitting) {
      return;
    }
    dialogRef.current?.close();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!room) {
      return;
    }

    const userId = Number(selectedTenantId);
    const parsedDueDay = Number(dueDateDay);

    if (!userId || Number.isNaN(userId)) {
      setError('Pilih penghuni terlebih dahulu.');
      return;
    }
    if (!startDate) {
      setError('Tanggal mulai sewa wajib diisi.');
      return;
    }
    if (Number.isNaN(parsedDueDay) || parsedDueDay < 1 || parsedDueDay > 31) {
      setError('Tanggal jatuh tempo harus antara 1 sampai 31.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await createLeaseRequest({
        userId,
        roomId: room.id,
        startDate,
        dueDateDay: parsedDueDay,
      });
      dialogRef.current?.close();
      await onSuccess(
        res.message || `Kamar ${room.roomNumber} berhasil disewakan.`,
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Gagal menyewakan kamar.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="assign-lease-title"
      closedby="any"
      className="m-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl"
    >
      {room && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <DoorOpen className="h-5 w-5" />
              </div>
              <div>
                <h1
                  id="assign-lease-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Sewakan Kamar {room.roomNumber}
                </h1>
                <p className="text-xs text-slate-500">
                  {room.type} &middot; {formatRupiah(room.monthlyPrice)} / bulan
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Tutup modal"
              disabled={submitting}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="lease-tenant"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
              >
                <UserCheck className="h-4 w-4 text-slate-400" />
                Pilih Penghuni
              </label>
              <select
                id="lease-tenant"
                autoFocus
                required
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                disabled={submitting || tenants.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-100"
              >
                {tenants.length === 0 ? (
                  <option value="">Belum ada data penghuni</option>
                ) : (
                  tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.name} ({tenant.email})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="lease-start-date"
                  className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
                >
                  <Calendar className="h-4 w-4 text-slate-400" />
                  Tanggal Mulai
                </label>
                <input
                  id="lease-start-date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="lease-due-day"
                  className="mb-1.5 block text-sm font-medium text-slate-700"
                >
                  Tanggal Jatuh Tempo (1–31)
                </label>
                <input
                  id="lease-due-day"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={dueDateDay}
                  onChange={(e) => setDueDateDay(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Menyewakan kamar akan mengubah status kamar menjadi{' '}
              <span className="font-semibold text-indigo-700">OCCUPIED</span>{' '}
              dan menerbitkan tagihan bulan pertama secara atomik.
            </p>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleRequestClose}
                disabled={submitting}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || tenants.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Konfirmasi Sewa
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}
