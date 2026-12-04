export type UserRole = 'OWNER' | 'TENANT';
export type RoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
export type InvoiceStatus = 'UNPAID' | 'PAID' | 'OVERDUE';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface ActiveLeaseSummary {
  id: number;
  userId: number;
  startDate: string;
  dueDateDay: number;
  isActive: boolean;
  user: User;
}

export interface Room {
  id: number;
  roomNumber: string;
  type: string;
  monthlyPrice: number;
  status: RoomStatus;
  activeLease: ActiveLeaseSummary | null;
  activeTenant: User | null;
}

export interface RoomSummary {
  total: number;
  available: number;
  occupied: number;
  maintenance: number;
}

export interface Lease {
  id: number;
  userId: number;
  roomId: number;
  startDate: string;
  dueDateDay: number;
  isActive: boolean;
  user?: User;
  room?: {
    id: number;
    roomNumber: string;
    type: string;
    monthlyPrice: number;
    status: RoomStatus;
  };
}

export interface Invoice {
  id: number;
  leaseId: number;
  periodMonth: string;
  amount: number;
  lateFee: number;
  status: InvoiceStatus;
  dueDate: string;
  paidAt: string | null;
  paymentIdempotencyKey: string | null;
  lease?: Lease;
}

export interface InvoiceSummary {
  totalRevenue: number;
  totalOutstanding: number;
  paidCount: number;
  unpaidCount: number;
  overdueCount: number;
}

export interface SimulateBillingData {
  generatedInvoicesCount: number;
  updatedOverdueCount: number;
  referenceDate: string;
  simulateDaysForward: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors?: unknown;
}
