import type {
  EmployeeRole,
  SheetPaymentStatus,
  SheetShiftPeriod,
  ShiftStatus,
} from '../constants/enums';

export interface EmployeeDto {
  id: string;
  displayName: string;
  role: EmployeeRole;
  isActive: boolean;
  hasPassword?: boolean;
  shiftStatus: ShiftStatus;
  activeShiftId: string | null;
  activeShiftStartedAt: string | null;
  activeShiftPeriod?: SheetShiftPeriod | null;
  activeShiftPeriodNeedsReview?: boolean;
}

export interface ShiftBreakDto {
  id: string;
  shiftId: string;
  startedAt: string;
  endedAt: string | null;
}

export interface ShiftDto {
  id: string;
  employeeId: string;
  employeeName?: string;
  status: ShiftStatus;
  shiftPeriod: SheetShiftPeriod | null;
  shiftPeriodNeedsReview?: boolean;
  startedAt: string;
  endedAt: string | null;
  breaks: ShiftBreakDto[];
  durationSeconds: number;
  workingSeconds: number;
  breakSeconds: number;
}

export interface ShiftSummaryDto {
  shiftId: string;
  employeeId: string;
  employeeName: string;
  status: ShiftStatus;
  shiftPeriod: SheetShiftPeriod | null;
  shiftPeriodNeedsReview?: boolean;
  timezone?: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  workingSeconds: number;
  breakSeconds: number;
  operationsCount: number;
  completedCount: number;
  cancelledCount: number;
  totalRub: string;
  totalUsdt: string;
  grossProfitRub: string;
  feesRub: string;
  netProfitRub: string;
  weightedSpreadPercent: string;
  avgOperationRub: string;
  sheetOrdersCount?: number;
  sheetOrdersRub?: string;
  sheetOrdersUsdt?: string;
  sheetOrdersProfitUsdt?: string;
  underfillRub?: string;
  overfillRub?: string;
}

export interface AuditLogDto {
  id: string;
  employeeName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  previousData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrderCategoryDto {
  id: string;
  name: string;
  profitPercent: string | null;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OrderStatusConfigDto {
  workflowName?: string;
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OrderSourceConfigDto {
  id: string;
  name: string;
  personalProfitPercent: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OrderAccountConfigDto {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OrderBankConfigDto {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface OrderMerchantConfigDto {
  id: string;
  name: string;
  groupName: string | null;
  coefficient: string;
  nightCoefficient: string | null;
  morningCoefficient: string | null;
  eveningCoefficient: string | null;
  defaultRate: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
}

export interface SheetOrderPhoneDto {
  id: string;
  sheetOrderId: string;
  phone: string;
  fullName: string | null;
  bankId: string | null;
  bankName: string | null;
  requisite: string | null;
  comment: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface SheetPaymentDto {
  id: string;
  sheetOrderId: string;
  clientRequestId?: string | null;
  phoneId?: string | null;
  recipientPhone?: string | null;
  recipientFullName?: string | null;
  rubAmount: string;
  rate: string;
  usdtAmount: string;
  isAutoUsdt: boolean;
  status: SheetPaymentStatus;
  coefficient: string | null;
  needsMerchant: boolean;
  effectiveUsdt: string;
  merchantId: string | null;
  merchantName: string | null;
  bankId: string | null;
  bankName: string | null;
  requisite: string | null;
  platformOrderId?: string | null;
  comment: string | null;
  createdAt: string;
}

export interface SheetOrderDto {
  internalId?: string;
  alreadyHandled?: boolean;
  previousEmployeeIds?: string[];
  id: string;
  orderNumber: number;
  dailyDate: string;
  dailyNumber: number;
  externalId: string | null;
  employeeId: string;
  employeeName: string;
  shiftId: string | null;
  shiftPeriod: SheetShiftPeriod;
  shiftStatus?: ShiftStatus | null;
  shiftPeriodNeedsReview?: boolean;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  sourceId: string | null;
  sourceName: string | null;
  sourceColor: string | null;
  statusId: string | null;
  statusName: string | null;
  statusWorkflowName?: string | null;
  statusColor: string | null;
  accountId: string | null;
  accountName: string | null;
  telegram: string | null;
  telegramId: string | null;
  phone: string | null;
  fullName: string | null;
  bankId: string | null;
  bankName: string | null;
  rate: string;
  rubAmount: string;
  usdtAmount: string;
  paidRub: string;
  remainingRub: string;
  appliedProfitPercent: string | null;
  appliedPersonalProfitPercent?: string | null;
  personalProfitNeedsReview?: boolean;
  profitRub: string;
  profitUsdt: string;
  personalProfitUsdt: string;
  comment: string | null;
  phones: SheetOrderPhoneDto[];
  paymentsCount: number;
  lostPaymentsCount: number;
  hasIncompleteCalculation: boolean;
  handoverState?: 'NONE' | 'OPEN' | 'ASSIGNED' | 'CLAIMED' | 'TRANSFERRED' | null;
  handoverFromEmployeeId?: string | null;
  handoverFromEmployeeName?: string | null;
  handoverFromShiftId?: string | null;
  handoverTargetEmployeeId?: string | null;
  handoverTargetEmployeeName?: string | null;
  handoverAssignedById?: string | null;
  handoverInitiatedAt?: string | null;
  handoverClaimedAt?: string | null;
  handoverComment?: string | null;
  handoverInitialRemainingRub?: string | null;
  handoverInitialPaidRub?: string | null;
  payments: SheetPaymentDto[];
  createdAt: string;
  updatedAt: string;
}

export interface SheetMerchantStatsDto {
  groupName: string;
  checksCount: number;
  turnoverUsdt: string;
  profitShareUsdt: string;
}

export interface SheetSourceStatsDto {
  sourceName: string;
  ordersCount: number;
  totalOrdersCount: number;
  turnoverUsdt: string;
  profitUsdt: string;
  personalProfitUsdt: string;
  spreadPercent: string;
  turnoverSharePercent: string;
  profitSharePercent: string;
  profitPerOrderUsdt: string;
}

export interface SheetShiftSummaryDto {
  ordersCount: number;
  releasedOrdersCount: number;
  paymentsCount: number;
  lostPaymentsCount: number;
  lostPaymentsRub: string;
  incompleteOrdersCount: number;
  totalRub: string;
  closedRub: string;
  totalUsdt: string;
  totalTurnoverUsdt: string;
  totalPaidRub: string;
  totalRemainingRub: string;
  underfillRub?: string;
  overfillRub?: string;
  totalProfitRub: string;
  totalProfitUsdt: string;
  totalPersonalProfitUsdt: string;
  postsProfitUsdt: string;
  spreadPercent: string;
  unreleasedUsdt: string;
  merchantStats: SheetMerchantStatsDto[];
  sourceStats: SheetSourceStatsDto[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface LostPaymentItemDto {
  lostAt?: string;
  id: string;
  sheetOrderId: string;
  phoneId?: string | null;
  recipientPhone?: string | null;
  recipientFullName?: string | null;
  orderNumber: number;
  dailyNumber: number;
  externalId: string | null;
  dailyDate: string;
  employeeId: string;
  employeeName: string;
  shiftId: string | null;
  shiftPeriod: SheetShiftPeriod;
  shiftStatus?: ShiftStatus | null;
  shiftPeriodNeedsReview?: boolean;
  rubAmount: string;
  usdtAmount: string;
  rate: string;
  merchantId: string | null;
  merchantName: string | null;
  bankId: string | null;
  bankName: string | null;
  requisite: string | null;
  platformOrderId: string | null;
  telegram: string | null;
  telegramId: string | null;
  fullName: string | null;
  phone: string | null;
  comment: string | null;
  status: SheetPaymentStatus;
  createdAt: string;
}

export interface LostPaymentsSummaryDto {
  totalCount: number;
  totalRub: string;
  totalUsdt: string;
}

export interface LostPaymentsResponseDto {
  items: LostPaymentItemDto[];
  summary: LostPaymentsSummaryDto;
}

export interface AdminShiftReportDetailDto {
  timedOrders?: number;
  averageSeconds?: number | null;
  shift: ShiftSummaryDto;
  summary: SheetShiftSummaryDto;
  orders: SheetOrderDto[];
  lostClosures: LostClosureDto[];
}

export interface LostClosureDto {
  id: string;
  paymentId: string;
  orderId: string;
  orderNumber: number;
  closedByName: string;
  shiftId: string | null;
  rubAmount: string;
  usdtAmount: string;
  platformOrderId?: string | null;
  closingComment?: string | null;
  closedAt: string;
}
