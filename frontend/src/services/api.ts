import axios from 'axios';
import type {
  ApiResponse,
  Invoice,
  InvoiceSummary,
  Lease,
  Room,
  RoomSummary,
  SimulateBillingData,
  User,
} from '../types';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
export const SWAGGER_URL = `${API_URL.replace(/\/api\/?$/, '')}/api-docs`;
export const WEBHOOK_SECRET =
  import.meta.env.VITE_WEBHOOK_SECRET || 'kostflow-webhook-secret-key';
export const TOKEN_STORAGE_KEY = 'kostflow_token';

export const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function loginRequest(email: string, password: string) {
  const response = await api.post<ApiResponse<{ token: string; user: User }>>(
    '/auth/login',
    { email, password },
  );
  return response.data;
}

export async function getMeRequest() {
  const response = await api.get<ApiResponse<{ user: User }>>('/auth/me');
  return response.data;
}

export async function getTenantsRequest() {
  const response = await api.get<ApiResponse<{ tenants: User[] }>>('/users/tenants');
  return response.data;
}

export async function createTenantRequest(payload: {
  name: string;
  email: string;
  password: string;
}) {
  const response = await api.post<ApiResponse<{ tenant: User }>>(
    '/users/tenants',
    payload,
  );
  return response.data;
}

export async function getRoomsRequest() {
  const response = await api.get<
    ApiResponse<{ rooms: Room[]; summary: RoomSummary }>
  >('/rooms');
  return response.data;
}

export async function createRoomRequest(payload: {
  roomNumber: string;
  type: string;
  monthlyPrice: number;
}) {
  const response = await api.post<
    ApiResponse<{
      room: Pick<Room, 'id' | 'roomNumber' | 'type' | 'monthlyPrice' | 'status'>;
    }>
  >('/rooms', payload);
  return response.data;
}

export async function updateRoomStatusRequest(
  roomId: number,
  status: 'AVAILABLE' | 'MAINTENANCE',
) {
  const response = await api.patch<
    ApiResponse<{
      room: Pick<Room, 'id' | 'roomNumber' | 'type' | 'monthlyPrice' | 'status'>;
    }>
  >(`/rooms/${roomId}/status`, { status });
  return response.data;
}

export async function getLeasesRequest() {
  const response = await api.get<ApiResponse<{ leases: Lease[] }>>('/leases');
  return response.data;
}

export async function createLeaseRequest(payload: {
  userId: number;
  roomId: number;
  startDate: string;
  dueDateDay: number;
}) {
  const response = await api.post<
    ApiResponse<{ lease: Lease; invoice: Invoice }>
  >('/leases', payload);
  return response.data;
}

export async function terminateLeaseRequest(leaseId: number) {
  const response = await api.patch<ApiResponse<{ lease: Lease }>>(
    `/leases/${leaseId}/terminate`,
  );
  return response.data;
}

export async function getInvoicesRequest() {
  const response = await api.get<
    ApiResponse<{ invoices: Invoice[]; summary?: InvoiceSummary }>
  >('/invoices');
  return response.data;
}

export async function simulateBillingRequest(simulateDaysForward = 3) {
  const response = await api.post<ApiResponse<SimulateBillingData>>(
    '/invoices/simulate-billing',
    { simulateDaysForward },
  );
  return response.data;
}

export async function simulateWebhookPaymentRequest(payload: {
  invoiceId: number;
  idempotencyKey: string;
  paidAmount: number;
}) {
  const response = await api.post<
    ApiResponse<{ invoice: Invoice; idempotent: boolean }>
  >('/webhooks/payment', payload, {
    headers: {
      'x-webhook-signature': WEBHOOK_SECRET,
    },
  });
  return response.data;
}

export default api;
