import { useState } from 'react';
import {
  Building2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { loginRequest } from '../services/api';
import type { User } from '../types';
import { extractErrorMessage } from '../utils/format';

interface LoginPageProps {
  onLoginSuccess: (token: string, user: User) => void;
}

const DEMO_OWNER = {
  email: 'owner@kostflow.id',
  password: 'demo123',
};

const DEMO_TENANT = {
  email: 'budi@kostflow.id',
  password: 'demo123',
};

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loadingMode, setLoadingMode] = useState<
    'form' | 'owner' | 'tenant' | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const performLogin = async (
    targetEmail: string,
    targetPassword: string,
    mode: 'form' | 'owner' | 'tenant',
  ) => {
    setError(null);
    setLoadingMode(mode);
    try {
      const response = await loginRequest(targetEmail, targetPassword);
      onLoginSuccess(response.data.token, response.data.user);
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          'Login gagal. Periksa kembali email, password, atau koneksi backend.',
        ),
      );
    } finally {
      setLoadingMode(null);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void performLogin(email.trim(), password, 'form');
  };

  const isBusy = loadingMode !== null;

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            KostFlow
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manajemen Kost &amp; Penagihan Otomatis
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Masuk ke Akun Anda
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Gunakan akun terdaftar atau coba langsung dengan tombol demo 1-klik.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isBusy}
                  placeholder="nama@kostflow.id"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isBusy}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:bg-slate-50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 focus:ring-2 focus:ring-slate-900/20 focus:outline-none disabled:opacity-60"
            >
              {loadingMode === 'form' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              Masuk
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              Akses Demo 1-Klik
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void performLogin(
                  DEMO_OWNER.email,
                  DEMO_OWNER.password,
                  'owner',
                )
              }
              className="flex flex-col items-start rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-left hover:border-indigo-300 hover:bg-indigo-50 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60"
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-900">
                  {loadingMode === 'owner' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-indigo-600" />
                  )}
                  Login Demo Owner
                </span>
              </div>
              <span className="mt-1 text-xs text-indigo-700/80">
                owner@kostflow.id
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                void performLogin(
                  DEMO_TENANT.email,
                  DEMO_TENANT.password,
                  'tenant',
                )
              }
              className="flex flex-col items-start rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-left hover:border-emerald-300 hover:bg-emerald-50 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none disabled:opacity-60"
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                  {loadingMode === 'tenant' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                  ) : (
                    <UserIcon className="h-4 w-4 text-emerald-600" />
                  )}
                  Login Demo Penghuni
                </span>
              </div>
              <span className="mt-1 text-xs text-emerald-700/80">
                budi@kostflow.id
              </span>
            </button>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          KostFlow &middot; Dashboard SaaS Manajemen Kost
        </p>
      </div>
    </div>
  );
}
