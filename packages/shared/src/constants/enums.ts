export const EmployeeRole = {
  EMPLOYEE: 'EMPLOYEE',
  TEAM_LEAD: 'TEAM_LEAD',
  ADMIN: 'ADMIN',
  TECH_ADMIN: 'TECH_ADMIN',
} as const;
export type EmployeeRole = (typeof EmployeeRole)[keyof typeof EmployeeRole];

export const EMPLOYEE_ROLE_LABELS: Record<EmployeeRole, string> = {
  EMPLOYEE: 'Сотрудник',
  TEAM_LEAD: 'Тимлид',
  ADMIN: 'Администратор',
  TECH_ADMIN: 'Технический администратор',
};

export const ShiftStatus = {
  NOT_IN_SHIFT: 'NOT_IN_SHIFT',
  WORKING: 'WORKING',
  ON_BREAK: 'ON_BREAK',
  FINISHED: 'FINISHED',
} as const;
export type ShiftStatus = (typeof ShiftStatus)[keyof typeof ShiftStatus];

export const SHIFT_STATUS_LABELS: Record<ShiftStatus, string> = {
  NOT_IN_SHIFT: 'Не начата',
  WORKING: 'Активна',
  ON_BREAK: 'Активна',
  FINISHED: 'Завершена',
};

export const OperationStatus = {
  DRAFT: 'DRAFT',
  IN_PROGRESS: 'IN_PROGRESS',
  IN_REVIEW: 'IN_REVIEW',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  DISPUTED: 'DISPUTED',
} as const;
export type OperationStatus = (typeof OperationStatus)[keyof typeof OperationStatus];

export const OPERATION_STATUS_LABELS: Record<OperationStatus, string> = {
  DRAFT: 'Черновик',
  IN_PROGRESS: 'В работе',
  IN_REVIEW: 'На проверке',
  COMPLETED: 'Завершена',
  CANCELLED: 'Отменена',
  DISPUTED: 'Спорная',
};

export const FeeType = {
  NONE: 'NONE',
  FIXED_RUB: 'FIXED_RUB',
  FIXED_USDT: 'FIXED_USDT',
  PERCENT_RUB: 'PERCENT_RUB',
} as const;
export type FeeType = (typeof FeeType)[keyof typeof FeeType];

export const FEE_TYPE_LABELS: Record<FeeType, string> = {
  NONE: 'Без комиссии',
  FIXED_RUB: 'Фикс. RUB',
  FIXED_USDT: 'Фикс. USDT',
  PERCENT_RUB: '% от суммы RUB',
};

export const RequisiteType = {
  CARD: 'CARD',
  SBP: 'SBP',
  ACCOUNT: 'ACCOUNT',
  OTHER: 'OTHER',
} as const;
export type RequisiteType = (typeof RequisiteType)[keyof typeof RequisiteType];

export const REQUISITE_TYPE_LABELS: Record<RequisiteType, string> = {
  CARD: 'Банковская карта',
  SBP: 'СБП',
  ACCOUNT: 'Расчётный счёт',
  OTHER: 'Другое',
};

export const RequisiteStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  UNDER_REVIEW: 'UNDER_REVIEW',
  ARCHIVED: 'ARCHIVED',
} as const;
export type RequisiteStatus = (typeof RequisiteStatus)[keyof typeof RequisiteStatus];

export const REQUISITE_STATUS_LABELS: Record<RequisiteStatus, string> = {
  ACTIVE: 'Активный',
  INACTIVE: 'Неактивный',
  UNDER_REVIEW: 'На проверке',
  ARCHIVED: 'Архивный',
};

export const Currency = {
  RUB: 'RUB',
  USDT: 'USDT',
} as const;
export type Currency = (typeof Currency)[keyof typeof Currency];

export const SheetPaymentStatus = {
  PAID: 'PAID',
  LOST: 'LOST',
} as const;
export type SheetPaymentStatus = (typeof SheetPaymentStatus)[keyof typeof SheetPaymentStatus];

export const SHEET_PAYMENT_STATUS_LABELS: Record<SheetPaymentStatus, string> = {
  PAID: 'Проведён',
  LOST: 'Потеряшка',
};

export const SheetShiftPeriod = {
  NIGHT: 'NIGHT',
  MORNING: 'MORNING',
  EVENING: 'EVENING',
} as const;
export type SheetShiftPeriod = (typeof SheetShiftPeriod)[keyof typeof SheetShiftPeriod];

export const SHEET_SHIFT_PERIOD_LABELS: Record<SheetShiftPeriod, string> = {
  NIGHT: 'Ночь',
  MORNING: 'Утро',
  EVENING: 'Вечер',
};
