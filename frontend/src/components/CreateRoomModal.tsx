import { useEffect, useRef, useState } from 'react';
import { Banknote, DoorOpen, Home, Loader2, Tag, X } from 'lucide-react';
import { createRoomRequest } from '../services/api';
import { extractErrorMessage } from '../utils/format';

interface CreateRoomModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

export function CreateRoomModal({
  open,
  onClose,
  onSuccess,
}: CreateRoomModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [roomNumber, setRoomNumber] = useState('');
  const [type, setType] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      setRoomNumber('');
      setType('');
      setMonthlyPrice('');
      setError(null);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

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

    const trimmedRoomNumber = roomNumber.trim();
    const trimmedType = type.trim();
    const parsedPrice = Number(monthlyPrice);

    if (!trimmedRoomNumber) {
      setError('Nomor kamar wajib diisi.');
      return;
    }
    if (!trimmedType) {
      setError('Tipe kamar wajib diisi.');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice <= 0) {
      setError('Harga bulanan harus berupa bilangan bulat lebih dari 0.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await createRoomRequest({
        roomNumber: trimmedRoomNumber,
        type: trimmedType,
        monthlyPrice: parsedPrice,
      });
      dialogRef.current?.close();
      await onSuccess(
        res.message || `Kamar ${trimmedRoomNumber} berhasil ditambahkan.`,
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Gagal menambahkan kamar.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="create-room-title"
      closedby="any"
      className="m-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl"
    >
      {open && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Home className="h-5 w-5" />
              </div>
              <div>
                <h1
                  id="create-room-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Tambah Kamar Baru
                </h1>
                <p className="text-xs text-slate-500">
                  Daftarkan unit kamar kost baru ke dalam daftar properti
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
                htmlFor="create-room-number"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
              >
                <DoorOpen className="h-4 w-4 text-slate-400" />
                Nomor Kamar
              </label>
              <input
                id="create-room-number"
                type="text"
                autoFocus
                required
                placeholder="Contoh: C-301"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="create-room-type"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
              >
                <Tag className="h-4 w-4 text-slate-400" />
                Tipe Kamar
              </label>
              <input
                id="create-room-type"
                type="text"
                list="room-type-options"
                required
                placeholder="Contoh: Standard, Deluxe, VIP"
                value={type}
                onChange={(e) => setType(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-100"
              />
              <datalist id="room-type-options">
                <option value="Standard" />
                <option value="Deluxe" />
                <option value="VIP" />
              </datalist>
            </div>

            <div>
              <label
                htmlFor="create-room-price"
                className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700"
              >
                <Banknote className="h-4 w-4 text-slate-400" />
                Harga Bulanan (Rp)
              </label>
              <input
                id="create-room-price"
                type="number"
                min={1}
                step={1}
                required
                placeholder="Contoh: 1500000"
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-100"
              />
            </div>

            <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Kamar baru akan otomatis berstatus{' '}
              <span className="font-semibold text-emerald-700">AVAILABLE</span>{' '}
              dan siap langsung disewakan kepada penghuni.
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
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan Kamar
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}
