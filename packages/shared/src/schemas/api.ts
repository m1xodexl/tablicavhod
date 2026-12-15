import { z } from 'zod';
import {
  EmployeeRole,
  FeeType,
  OperationStatus,
  RequisiteStatus,
  RequisiteType,
} from '../constants/enums';

const decimalInput = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim().replace(',', '.'));

const positiveDecimal = decimalInput.refine(
  (value) => /^\d+(\.\d{1,4})?$/.test(value) && Number(value) > 0,
  'Должно быть положительным числом',
);

const nonNegativeDecimal = decimalInput.refine(
  (value) => /^\d+(\.\d{1,4})?$/.test(value) && Number(value) >= 0,
  'Должно быть неотрицательным числом',
);

export const employeePasswordSchema = z.string({ required_error: 'Укажите пароль' })
  .min(6, 'Пароль должен содержать минимум 6 символов')
  .max(128, 'Пароль должен содержать не более 128 символов')
  .refine(value => value.trim().length > 0, 'Пароль не может состоять только из пробелов');

export const selectEmployeeSchema = z.object({
  employeeId: z.string().uuid('Некорректный идентификатор сотрудника'),
  password: z.string({ required_error: 'Введите пароль' }).min(1, 'Введите пароль').max(128),
});

export const createEmployeeSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  password: employeePasswordSchema,
  role: z.nativeEnum(EmployeeRole).default(EmployeeRole.EMPLOYEE),
});

export const updateEmployeeSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  role: z.nativeEnum(EmployeeRole).optional(),
  isActive: z.boolean().optional(),
});

export const createPlatformSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(30),
  description: z.string().max(300).optional(),
  defaultFeeType: z.nativeEnum(FeeType).default(FeeType.NONE),
  defaultFeeValue: nonNegativeDecimal.default('0'),
  comment: z.string().max(500).optional(),
});

export const updatePlatformSchema = createPlatformSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createMerchantSchema = z.object({
  name: z.string().min(2).max(100),
  code: z.string().min(2).max(30),
  defaultFeeType: z.nativeEnum(FeeType).default(FeeType.NONE),
  defaultFeeValue: nonNegativeDecimal.default('0'),
  comment: z.string().max(500).optional(),
});

export const updateMerchantSchema = createMerchantSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createRequisiteSchema = z.object({
  bankName: z.string().min(2).max(80),
  type: z.nativeEnum(RequisiteType),
  maskedIdentifier: z.string().min(4).max(80),
  platformId: z.string().uuid(),
  employeeId: z.string().uuid().optional().nullable(),
  status: z.nativeEnum(RequisiteStatus).default(RequisiteStatus.ACTIVE),
  comment: z.string().max(500).optional(),
});

export const updateRequisiteSchema = createRequisiteSchema.partial();

export const createOperationSchema = z.object({
  externalId: z.string().max(100).optional().nullable(),
  platformId: z.string().uuid(),
  merchantId: z.string().uuid(),
  requisiteId: z.string().uuid().optional().nullable(),
  rubAmount: positiveDecimal,
  buyRate: positiveDecimal.optional(),
  sellRate: positiveDecimal.optional().nullable(),
  platformFeeType: z.nativeEnum(FeeType).default(FeeType.NONE),
  platformFeeValue: nonNegativeDecimal.default('0'),
  merchantFeeType: z.nativeEnum(FeeType).default(FeeType.NONE),
  merchantFeeValue: nonNegativeDecimal.default('0'),
  additionalExpensesRub: nonNegativeDecimal.default('0'),
  status: z.nativeEnum(OperationStatus).default(OperationStatus.IN_PROGRESS),
  comment: z.string().max(1000).optional().nullable(),
  documentRef: z.string().max(300).optional().nullable(),
  reason: z.string().max(300).optional(),
});

export const updateOperationSchema = createOperationSchema.partial();

export const operationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
  search: z.string().max(120).optional(),
  status: z.nativeEnum(OperationStatus).optional(),
  employeeId: z.string().uuid().optional(),
  platformId: z.string().uuid().optional(),
  merchantId: z.string().uuid().optional(),
  requisiteId: z.string().uuid().optional(),
  shiftId: z.string().uuid().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  sortBy: z
    .enum(['createdAt', 'completedAt', 'rubAmount', 'usdtAmount', 'netProfitRub', 'spreadPercent', 'status'])
    .default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});
