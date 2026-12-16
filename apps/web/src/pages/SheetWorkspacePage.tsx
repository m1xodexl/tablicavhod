import { OrderElapsed } from '../widgets/Elapsed';
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Coins,
  Copy,
  Download,
  Loader2,
  MessageSquareText,
  Plus,
  Profit,
  Receipt,
  Search,
  Send,
  Wallet,
  Filter,
} from '../shared/ui/icons';
import { Fragment, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';

import {
  EmployeeDto,
  EmployeeRole,
  OrderAccountConfigDto,
  OrderBankConfigDto,
  OrderMerchantConfigDto,
  OrderSourceConfigDto,
  OrderStatusConfigDto,
  SheetOrderDto,
  SheetPaymentDto,
  SheetPaymentStatus,
  SheetShiftSummaryDto,
  ShiftDto,
  ShiftStatus,
  aggregateVhodAnalytics,
  formatRub,
  formatUsdt,
  resolveMerchantCoefficientForShift,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { getDictBadgeClass, getDictOptionColor } from '../shared/lib/colors';
import { formatSheetOrdersForClipboard } from '../shared/lib/clipboard';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, Input, Modal, cn } from '../shared/ui/primitives';
import { LostCaseModal, LostCasePreviewInfo } from '../widgets/LostCaseModal';
const SheetOrderPanel = lazy(() => import('../widgets/SheetOrderPanel').then((module) => ({ default: module.SheetOrderPanel })));

interface DictionariesResponse {
  statuses: OrderStatusConfigDto[];
  sources: OrderSourceConfigDto[];
  accounts: OrderAccountConfigDto[];
  banks: OrderBankConfigDto[];
  merchants: OrderMerchantConfigDto[];
}

interface SheetOrdersResponse {
  items: SheetOrderDto[];
  summary: SheetShiftSummaryDto;
  totalItems: number;
  page: number;
  pageSize: number;
}

interface EditableCellProps {
  value: string | null;
  placeholder?: string;
  label?: string;
  displayValue?: string;
  numeric?: boolean;
  className?: string;
  onCommit: (nextValue: string | null) => void;
  onCopy?: (value: string) => void;
  readOnly?: boolean;
}

function EditableCell({ value, placeholder = '—', label, displayValue, numeric, className, onCommit, onCopy, readOnly = false }: EditableCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  useEffect(() => () => {
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
  }, []);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    const normalized = numeric ? trimmed.replace(',', '.') : trimmed;
    const prev = value ?? '';
    setDraft(prev);
    if (normalized !== prev) {
      onCommit(normalized === '' ? null : normalized);
    }
  };

  if (readOnly && !onCopy) {
    return <span className={cn('block px-1.5 truncate', numeric && 'text-right tabular-nums', className)} title={value ?? placeholder}>{displayValue ?? (value || placeholder)}</span>;
  }

  if (editing && !readOnly) {
    return (
      <input
        autoFocus
        aria-label={label ?? placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(value ?? '');
            setEditing(false);
          }
        }}
        className={cn(
          'w-full h-[26px] px-1.5 rounded-sm border border-accent bg-bg text-[12px] text-text-primary focus:outline-none',
          numeric && 'text-right tabular-nums',
          className,
        )}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={(event) => {
        if (event.detail === 0 && onCopy && value) {
          onCopy(value);
        } else if (!onCopy || !value) {
          if (!readOnly) setEditing(true);
        } else if (event.detail === 1) {
          copyTimer.current = window.setTimeout(() => onCopy(value), 280);
        } else if (copyTimer.current !== null) {
          window.clearTimeout(copyTimer.current);
          copyTimer.current = null;
        }
      }}
      onDoubleClick={onCopy ? () => {
        if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
        copyTimer.current = null;
        if (!readOnly) setEditing(true);
      } : undefined}
      onKeyDown={onCopy && !readOnly ? (event) => {
        if (event.key === 'F2') { event.preventDefault(); setEditing(true); }
      } : undefined}
      className={cn(
        'group w-full h-[26px] px-1.5 rounded-sm text-left text-[12px] truncate hover:bg-hover/80 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent transition-colors',
        onCopy ? 'cursor-copy' : 'cursor-text',
        numeric && 'text-right tabular-nums',
        !value && 'text-text-muted',
        className,
      )}
      title={onCopy && value ? `${value} · Нажмите, чтобы скопировать${readOnly ? '' : ', двойной клик или F2 — изменить'}` : value ?? placeholder}
      aria-label={onCopy && value ? `Скопировать ${value}${readOnly ? '' : '. F2 — изменить'}` : (label ?? placeholder)}
    >
      {onCopy && value ? (
        <span className="flex min-w-0 items-center gap-1">
          <span className="min-w-0 flex-1 truncate">{value}</span>
          <Copy className="h-3 w-3 shrink-0 text-text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
        </span>
      ) : displayValue ?? (value || placeholder)}
    </button>
  );
}

function InlinePaymentRow({
  order,
  payment,
  index,
  merchants,
  disabled,
  onSave,
  onRequestLost,
  onOpenPanel,
}: {
  order: SheetOrderDto;
  payment: SheetPaymentDto;
  index: number;
  merchants: OrderMerchantConfigDto[];
  disabled?: boolean;
  onSave: (patch: Record<string, unknown>) => void;
  onRequestLost: () => void;
  onOpenPanel: () => void;
}) {
  const [rub, setRub] = useState(payment.rubAmount);
  const [usdt, setUsdt] = useState(payment.usdtAmount);

  useEffect(() => {
    setRub(payment.rubAmount);
    setUsdt(payment.usdtAmount);
  }, [payment.rubAmount, payment.usdtAmount]);

  const isLost = payment.status === SheetPaymentStatus.LOST;
  const locked = disabled || (order.statusWorkflowName ?? order.statusName)?.trim().toLowerCase() === 'релиз';

  const commitRub = () => {
    const clean = rub.replace(',', '.').replace(/\s+/g, '').trim();
    if (!clean || clean === payment.rubAmount) {
      setRub(payment.rubAmount);
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(clean)) {
      setRub(payment.rubAmount);
      return;
    }
    setRub(payment.rubAmount);
    onSave({ rubAmount: clean });
  };

  const commitUsdt = () => {
    const clean = usdt.replace(',', '.').replace(/\s+/g, '').trim();
    if (!clean || clean === payment.usdtAmount) {
      setUsdt(payment.usdtAmount);
      return;
    }
    if (!/^\d+(\.\d{1,12})?$/.test(clean)) {
      setUsdt(payment.usdtAmount);
      return;
    }
    setUsdt(payment.usdtAmount);
    onSave({ usdtAmount: clean, isAutoUsdt: false });
  };

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-[11px] tabular-nums transition-colors',
        isLost
          ? 'border-danger bg-danger/25 text-danger'
          : 'border-border bg-surface text-text-primary',
      )}
    >
      <span className={cn('font-semibold w-6', isLost ? 'text-danger' : 'text-text-muted')}>
        #{index + 1}
      </span>

      {isLost && (
        <span className="px-1.5 py-0.5 rounded bg-critical text-white text-[10px] font-semibold">
          Потеряшка
        </span>
      )}

      <div className="flex items-center gap-1">
        <span className="text-[10px] text-text-muted">₽:</span>
        <input
          type="text"
          value={rub}
          disabled={locked}
          aria-label={`Рубли чека ${index + 1}`}
          onChange={(e) => setRub(e.target.value)}
          onBlur={commitRub}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setRub(payment.rubAmount);
          }}
          className="h-[24px] w-[88px] rounded border border-border bg-bg px-1.5 text-[11px] font-medium text-text-primary focus:border-accent focus:outline-none tabular-nums"
        />
      </div>

      <div className="flex items-center gap-1">
        <span className="text-[10px] text-text-muted">$:</span>
        <input
          type="text"
          value={usdt}
          disabled={locked}
          aria-label={`USDT чека ${index + 1}`}
          onChange={(e) => setUsdt(e.target.value)}
          onBlur={commitUsdt}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setUsdt(payment.usdtAmount);
          }}
          className="h-[24px] w-[78px] rounded border border-border bg-bg px-1.5 text-[11px] font-medium text-info focus:border-accent focus:outline-none tabular-nums"
        />
      </div>

      <select
        value={payment.merchantId ?? ''}
        disabled={locked}
        aria-label={`Площадка чека ${index + 1}`}
        onChange={(e) => onSave({ merchantId: e.target.value })}
        className={cn(
          'h-[24px] rounded border bg-bg px-1.5 text-[11px] focus:border-accent focus:outline-none',
          payment.coefficient === null ? 'border-warning/60 text-warning' : 'border-border text-text-primary',
        )}
      >
        <option value="" disabled>Выберите площадку</option>
        {merchants.map((m) => {
          const coef = resolveMerchantCoefficientForShift(m, order.shiftPeriod);
          return (
            <option key={m.id} value={m.id}>
              {m.name} (×{Number(coef)})
            </option>
          );
        })}
      </select>

      {payment.coefficient !== null ? (
        <span className={cn('text-[11px] tabular-nums', isLost ? 'text-danger' : 'text-text-muted')}>
          ×{Number(payment.coefficient)} → <strong className="text-text-primary">{Number(payment.effectiveUsdt).toFixed(2)} $</strong>
        </span>
      ) : (
        <span className="px-1.5 py-0.5 rounded bg-warning/20 text-warning text-[10px] font-medium">
          Неполный расчёт (нет площадки)
        </span>
      )}

      <select
        value={payment.status}
        disabled={disabled}
        aria-label={`Статус чека ${index + 1}`}
        onChange={(e) => {
          if (e.target.value === SheetPaymentStatus.LOST && !isLost) {
            onRequestLost();
            return;
          }
          onSave({ status: e.target.value });
        }}
        className={cn(
          'h-[24px] px-1.5 rounded text-[10.5px] font-semibold border transition-colors cursor-pointer focus:outline-none',
          isLost
            ? 'bg-critical border-danger text-white'
            : 'bg-elevated border-border text-text-secondary hover:border-accent/60',
        )}
      >
        <option value={SheetPaymentStatus.PAID}>Проведён</option>
        <option value={SheetPaymentStatus.LOST}>Потеряшка</option>
      </select>

      <button
        type="button"
        onClick={onOpenPanel}
        className="ml-auto h-[24px] px-2 rounded border border-border bg-elevated/60 hover:bg-hover text-[10.5px] text-text-secondary hover:text-text-primary"
        title="Открыть карточку заявки (банк, реквизит, комментарий, удаление)"
      >
        Карточка
      </button>
    </div>
  );
}

function InlineNewPaymentRow({
  order,
  merchants,
  isPending,
  onAdd,
  onCancel,
}: {
  order: SheetOrderDto;
  merchants: OrderMerchantConfigDto[];
  isPending: boolean;
  onAdd: (payload: {
    rubAmount: string;
    usdtAmount: string;
    merchantId: string | null;
    status: SheetPaymentStatus;
  }) => void;
  onCancel: () => void;
}) {
  const [rub, setRub] = useState(Number(order.remainingRub) > 0 ? order.remainingRub : '');
  const [usdt, setUsdt] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [status, setStatus] = useState<SheetPaymentStatus>(SheetPaymentStatus.PAID);

  const selectedMerchant = merchants.find((m) => m.id === merchantId);
  const previewCoef = selectedMerchant
    ? resolveMerchantCoefficientForShift(selectedMerchant, order.shiftPeriod)
    : null;

  const submit = () => {
    const cleanRub = rub.replace(',', '.').replace(/\s+/g, '').trim();
    const cleanUsdt = usdt.replace(',', '.').replace(/\s+/g, '').trim();
    if (!/^\d+(\.\d{1,2})?$/.test(cleanRub) || Number(cleanRub) <= 0) return;
    if (!/^\d+(\.\d{1,12})?$/.test(cleanUsdt) || Number(cleanUsdt) <= 0) return;
    if (!selectedMerchant) return;
    onAdd({
      rubAmount: cleanRub,
      usdtAmount: cleanUsdt,
      merchantId,
      status,
    });
  };

  const cleanRub = rub.replace(',', '.').replace(/\s+/g, '').trim();
  const cleanUsdt = usdt.replace(',', '.').replace(/\s+/g, '').trim();
  const isValidRub = /^\d+(\.\d{1,2})?$/.test(cleanRub) && Number(cleanRub) > 0;
  const isValidUsdt = /^\d+(\.\d{1,12})?$/.test(cleanUsdt) && Number(cleanUsdt) > 0;
  const paymentHint = !isValidRub
    ? 'Введите сумму в рублях больше нуля'
    : !isValidUsdt
      ? 'Введите сумму USDT с чека больше нуля'
      : !selectedMerchant ? 'Выберите площадку' : null;

  return (
    <div className="workspace-payment-enter rounded-lg border border-border bg-surface px-3 py-3 text-[12px]">
      <div className="mb-2.5 text-[12px] font-semibold text-text-primary">Новый чек</div>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2.5">
        <label className="flex w-[130px] flex-col gap-1">
          <span className="text-[11px] font-medium text-text-secondary">Рубли</span>
          <input
            type="text"
            inputMode="decimal"
            value={rub}
            onChange={(e) => setRub(e.target.value)}
            placeholder="Сумма в ₽"
            aria-label="Сумма нового платежа в рублях"
            aria-describedby={!isValidRub ? `payment-hint-${order.id}` : undefined}
            className="h-9 w-full rounded-md border border-border bg-bg px-2.5 text-[12px] tabular-nums text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
        <label className="flex w-[140px] flex-col gap-1">
          <span className="text-[11px] font-medium text-text-secondary">USDT с чека</span>
          <input
            type="text"
            inputMode="decimal"
            value={usdt}
            onChange={(e) => setUsdt(e.target.value)}
            placeholder="Сумма в USDT"
            aria-label="Сумма нового платежа в USDT"
            aria-describedby={isValidRub && !isValidUsdt ? `payment-hint-${order.id}` : undefined}
            className="h-9 w-full rounded-md border border-border bg-bg px-2.5 text-[12px] tabular-nums text-text-primary focus:border-accent focus:outline-none"
          />
        </label>
        <label className="flex min-w-[180px] flex-col gap-1">
          <span className="text-[11px] font-medium text-text-secondary">Площадка</span>
          <select
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
            aria-label="Площадка нового платежа"
            className="h-9 w-full rounded-md border border-border bg-bg px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="" disabled>Выберите площадку</option>
            {merchants.map((m) => {
              const coef = resolveMerchantCoefficientForShift(m, order.shiftPeriod);
              return <option key={m.id} value={m.id}>{m.name} (×{Number(coef)})</option>;
            })}
          </select>
        </label>
        <label className="flex min-w-[130px] flex-col gap-1">
          <span className="text-[11px] font-medium text-text-secondary">Статус</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as SheetPaymentStatus)}
            aria-label="Статус нового платежа"
            className="h-9 rounded-md border border-border bg-bg px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value={SheetPaymentStatus.PAID}>Проведён</option>
            <option value={SheetPaymentStatus.LOST}>Потеряшка</option>
          </select>
        </label>
        <Button size="sm" variant="primary" disabled={isPending || !isValidRub || !isValidUsdt || !selectedMerchant} onClick={submit} className="h-9 px-4">
          {isPending ? 'Добавление…' : 'Добавить'}
        </Button>
        <Button size="sm" variant="ghost" disabled={isPending} onClick={onCancel} className="h-9">
          Отмена
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-secondary" aria-live="polite">
        {previewCoef !== null && <span>Коэффициент {Number(previewCoef).toLocaleString('ru-RU', { maximumFractionDigits: 4 })}</span>}
        {paymentHint && <span id={`payment-hint-${order.id}`}>{paymentHint}</span>}
      </div>
    </div>
  );
}

export function SheetWorkspacePage({ shift, ownOrders = false, teamOrders = false }: { shift: ShiftDto | null; ownOrders?: boolean; teamOrders?: boolean }) {
  const [exportingReport, setExportingReport] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const employeeName = useWorkspaceStore((s) => s.employeeName) ?? 'Сотрудник';
  const currentEmployeeId = useWorkspaceStore((s) => s.employeeId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const syncConnected = useWorkspaceStore((s) => s.syncConnected);
  const isAdmin = role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN;
  const isManager = isAdmin || role === EmployeeRole.TEAM_LEAD;
  const useGlobalNumber = isManager && !ownOrders;
  const visibleNumber = (order: SheetOrderDto) => useGlobalNumber ? order.orderNumber : order.dailyNumber;
  const isReadOnlyShift = !isManager && !shift;

  const [compactView, setCompactView] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [sourceId, setSourceId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [shiftScope, setShiftScope] = useState<'current' | 'all'>(isManager && !ownOrders ? 'all' : 'current');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [panelInitialTab, setPanelInitialTab] = useState<'info' | 'payments'>('info');
  const [openPhonesOrderId, setOpenPhonesOrderId] = useState<string | null>(null);
  const [phoneMenuPosition, setPhoneMenuPosition] = useState({ top: 0, left: 0 });
  const [expandedPaymentOrderIds, setExpandedPaymentOrderIds] = useState<Record<string, boolean>>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [onlyLost, setOnlyLost] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [lostDraft, setLostDraft] = useState<{
    mode: 'existing' | 'new';
    orderId: string;
    paymentId?: string;
    newPayload?: {
      rubAmount: string;
      usdtAmount: string;
      merchantId: string | null;
      status: SheetPaymentStatus;
    };
    preview: LostCasePreviewInfo;
  } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const orderIdParam = searchParams.get('orderId');
  const tabParam = searchParams.get('tab');

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [shiftScope, debouncedSearch, sourceId, statusId, accountId, employeeId, onlyLost]);

  useEffect(() => {
    if (!orderIdParam) return;
    setSelectedOrderId(orderIdParam);
    setPanelInitialTab(tabParam === 'payments' ? 'payments' : 'info');
  }, [orderIdParam, tabParam]);

  const openOrder = (id: string, tab: 'info' | 'payments' = 'info') => {
    setPanelInitialTab(tab);
    setSelectedOrderId(id);
  };

  const toggleOrderPayments = (id: string) => {
    setExpandedPaymentOrderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyField = (value: string, label: string) => {
    void navigator.clipboard.writeText(value).then(
      () => pushToast({ title: `${label} скопирован${label === 'ФИО' ? 'о' : ''}`, variant: 'success' }),
      () => pushToast({ title: 'Не удалось скопировать', variant: 'danger' }),
    );
  };

  useEffect(() => {
    if (!openPhonesOrderId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-phone-menu]')) return;
      setOpenPhonesOrderId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPhonesOrderId(null);
    };
    const onScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-phone-menu="panel"]')) return;
      setOpenPhonesOrderId(null);
    };
    const onResize = () => setOpenPhonesOrderId(null);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [openPhonesOrderId]);

  const { data: dicts } = useQuery({
    queryKey: ['dictionaries'],
    queryFn: () => api.get<DictionariesResponse>('/dictionaries'),
  });

  const { data: employees } = useQuery({
    queryKey: ['employees-list-filter'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
    enabled: isManager,
  });

  const internalLookup = isManager && /^VH-\d{1,10}$/i.test(debouncedSearch.trim());
  const params = new URLSearchParams();
  params.set('shiftId', internalLookup ? 'all' : shiftScope);
  if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
  if (!internalLookup) {
    if (sourceId) params.set('sourceId', sourceId);
    if (statusId) params.set('statusId', statusId);
    if (accountId) params.set('accountId', accountId);
    if (ownOrders && currentEmployeeId) params.set('employeeId', currentEmployeeId);
    else if (isManager && employeeId) params.set('employeeId', employeeId);
    if (teamOrders) params.set('excludeSelf', 'true');
    if (onlyLost) params.set('onlyLost', 'true');
  }
  const listParams = new URLSearchParams(params);
  listParams.set('page', String(page));
  listParams.set('pageSize', '50');

  const { data: handoversBadgeData } = useQuery({
    queryKey: ['handovers', 'toolbar-count'],
    queryFn: () => api.get<{ totalCount: number }>('/sheet-orders/handovers'),
  });
  const handoversBadgeCount = handoversBadgeData?.totalCount ?? 0;

  const { data: sheetData, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['sheet-orders', shiftScope, shiftScope === 'current' ? shift?.id : null, debouncedSearch, sourceId, statusId, accountId, employeeId, currentEmployeeId, ownOrders, teamOrders, onlyLost, page],
    queryFn: () => api.get<SheetOrdersResponse>(`/sheet-orders?${listParams.toString()}`),
    enabled: !ownOrders || Boolean(currentEmployeeId),
  });

  const { data: selectedOrderDetail } = useQuery({
    queryKey: ['sheet-orders', 'detail', selectedOrderId],
    queryFn: () => api.get<SheetOrderDto>(`/sheet-orders/${selectedOrderId}`),
    enabled: Boolean(selectedOrderId),
  });

  const createOrderMut = useMutation({
    mutationFn: () => {
      const defaultStatusId =
        dicts?.statuses.find((s) => (s.workflowName ?? s.name).toLowerCase() === 'нерелиз')?.id ??
        dicts?.statuses[0]?.id ??
        null;
      const defaultSourceId =
        dicts?.sources.find((s) => s.name.toLowerCase().includes('постоянник'))?.id ??
        dicts?.sources[0]?.id ??
        null;
      return api.post<{ order: SheetOrderDto; warning?: string | null }>('/sheet-orders', {
        sourceId: defaultSourceId,
        statusId: defaultStatusId,
        accountId: null,
        bankId: dicts?.banks[0]?.id ?? null,
        rubAmount: '0.00',
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      setSelectedOrderId(res.order.id);
      pushToast({ title: `Создана заявка №${visibleNumber(res.order)}`, variant: 'success' });
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({
        title: 'Не удалось создать заявку',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const patchOrderMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      api.patch<{ order: SheetOrderDto; warning?: string | null }>(`/sheet-orders/${id}`, patch),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['handovers'] });
      if (res.warning) {
        pushToast({ title: 'Внимание', description: res.warning, variant: 'default' });
      }
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка сохранения',
        description: err instanceof ApiError ? err.message : 'Проверьте введённое значение',
        variant: 'danger',
      });
    },
  });

  const [addingPaymentOrderIds, setAddingPaymentOrderIds] = useState<Record<string, boolean>>({});

  const togglePaymentStatusMut = useMutation({
    mutationFn: ({
      orderId,
      paymentId,
      status,
    }: {
      orderId: string;
      paymentId: string;
      status: SheetPaymentStatus;
    }) => api.patch<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/payments/${paymentId}`, { status }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка обновления платежа',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const patchPaymentMut = useMutation({
    mutationFn: ({
      orderId,
      paymentId,
      patch,
    }: {
      orderId: string;
      paymentId: string;
      patch: Record<string, unknown>;
    }) => api.patch<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/payments/${paymentId}`, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка сохранения платежа',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const addPaymentMut = useMutation({
    mutationFn: ({
      orderId,
      payload,
    }: {
      orderId: string;
      payload: { rubAmount: string; usdtAmount?: string; merchantId: string | null; status: SheetPaymentStatus };
    }) => api.post<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/payments`, payload),
    onSuccess: (_res, vars) => {
      setAddingPaymentOrderIds((prev) => ({ ...prev, [vars.orderId]: false }));
      setExpandedPaymentOrderIds((prev) => ({ ...prev, [vars.orderId]: true }));
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
      pushToast({ title: 'Платёж добавлен', variant: 'success' });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка добавления платежа',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const allOrders = sheetData?.items ?? [];
  const totalLostPaymentsCount = sheetData?.summary.lostPaymentsCount ?? 0;
  const orders = allOrders;
  // Переданный остаток виден в каждой предыдущей строке одной цепочки.
  const currentParts = internalLookup ? orders.filter(o => o.handoverState !== 'TRANSFERRED') : [];
  const currentPart = currentParts.length === 1 && orders.length === sheetData?.totalItems
    ? currentParts[0] : undefined;
  const openPhoneOrder = orders.find((item) => item.id === openPhonesOrderId);
  const summary = sheetData?.summary;
  const selectedOrder = selectedOrderDetail ?? allOrders.find((o) => o.id === selectedOrderId) ?? null;
  const totalPages = Math.max(1, Math.ceil((sheetData?.totalItems ?? 0) / 50));

  useEffect(() => {
    if (sheetData && page > totalPages) setPage(totalPages);
  }, [page, totalPages, sheetData]);

  const statuses = dicts?.statuses ?? [];
  const sources = dicts?.sources ?? [];
  const accounts = dicts?.accounts ?? [];
  const banks = dicts?.banks ?? [];
  const merchants = dicts?.merchants ?? [];
  const ordersWithPayments = orders.filter((o) => o.payments.length > 0);
  const allPaymentsExpanded =
    ordersWithPayments.length > 0 && ordersWithPayments.every((o) => expandedPaymentOrderIds[o.id]);
  const tableColCount = isManager ? 19 : 18;

  const filterCount = [accountId, sourceId, statusId, employeeId, isManager && shiftScope === 'current'].filter(Boolean).length;

  const toggleAllPayments = () => {
    if (allPaymentsExpanded) {
      setExpandedPaymentOrderIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const o of ordersWithPayments) next[o.id] = true;
      setExpandedPaymentOrderIds(next);
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden relative">
      <div className="sheet-scroll flex-1 flex flex-col min-w-0 min-h-0">
        {/* Верхняя часть: 4 KPI-карточки + Новая заявка */}
        <div className="sheet-summary flex flex-col items-stretch xl:flex-row xl:items-center justify-between gap-3">
          <div className="metric-grid sheet-metrics workspace-summary-enter grid w-full grid-cols-2 lg:grid-cols-4 flex-1 min-w-0">
            <div className="metric">
              <Coins className="metric-icon text-accent" />
              <div className="metric-content">
                <div className="text-[11px] font-medium text-text-secondary leading-tight">Оборот $ / ₽</div>
                <div className="mt-1 text-[19px] font-semibold tracking-tight tabular-nums text-text-primary">
                  {isLoading ? '—' : formatUsdt(summary?.totalTurnoverUsdt ?? 0).replace('USDT', '$')}
                </div>
                <div className="mt-0.5 text-[11px] text-text-muted tabular-nums">
                  {isLoading ? 'Загрузка...' : `${formatRub(summary?.closedRub ?? '0')} · Спред ${summary?.spreadPercent ?? '0.00'}%`}
                </div>
              </div>
            </div>

            <div className="metric">
              <Clock className="metric-icon text-warning" />
              <div className="metric-content">
                <div className="text-[11px] font-medium text-text-secondary leading-tight">{internalLookup ? 'Текущий остаток' : 'Нерелиз ($)'}</div>
                <div className="mt-1 text-[19px] font-semibold tracking-tight tabular-nums text-text-primary">
                  {isLoading ? '—' : internalLookup
                    ? (currentPart ? formatRub(currentPart.remainingRub) : '—')
                    : formatUsdt(summary?.unreleasedUsdt ?? 0).replace('USDT', '$')}
                </div>
                <div className="mt-0.5 text-[11px] text-warning tabular-nums">
                  {isLoading ? 'Загрузка...' : internalLookup
                    ? (currentPart?.employeeName ?? (orders.length ? 'Проверьте строки заявки' : 'Нет заявок'))
                    : `Остаток: ${formatRub(summary?.totalRemainingRub ?? '0')}`}
                </div>
              </div>
            </div>

            <div className="metric">
              <Receipt className="metric-icon text-info" />
              <div className="metric-content">
                <div className="text-[11px] font-medium text-text-secondary leading-tight">Релиз / чеки</div>
                <div className="mt-1 text-[19px] font-semibold tracking-tight tabular-nums text-text-primary">
                  {isLoading ? (
                    '—'
                  ) : (
                    <>
                      {summary?.releasedOrdersCount ?? 0}{' '}
                      <span className="text-text-muted font-normal text-[13px]">/ {summary?.paymentsCount ?? 0}</span>
                    </>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-text-secondary flex items-center gap-1.5 flex-wrap">
                  <span>Всего строк: {isLoading ? '—' : (summary?.ordersCount ?? 0)}</span>
                  {(summary?.lostPaymentsCount ?? 0) > 0 && (
                    <span className="text-danger font-medium">
                      Потеряшек: {summary?.lostPaymentsCount} ({formatRub(summary?.lostPaymentsRub ?? '0')})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="metric">
              <Profit className="metric-icon text-success" />
              <div className="metric-content">
                <div className="text-[11px] font-medium text-text-secondary leading-tight">Прибыль ($)</div>
                <div className={cn("mt-1 text-[19px] font-semibold tracking-tight tabular-nums", Number(summary?.totalProfitUsdt) < 0 ? "text-danger" : "text-success")}>
                  {isLoading ? '—' : formatUsdt(summary?.totalProfitUsdt ?? 0).replace('USDT', '$')}
                </div>
                <div className="mt-0.5 text-[11px] text-text-secondary tabular-nums">
                  <span className="inline-block">Личная: {Number(summary?.totalPersonalProfitUsdt ?? 0).toFixed(2)} $</span>{' '}<span className="inline-block">Посты: {Number(summary?.postsProfitUsdt ?? 0).toFixed(2)} $</span>
                </div>
                {(summary?.incompleteOrdersCount ?? 0) > 0 && (
                  <div className="text-[10px] text-warning truncate">
                    ⚠ Без площадки: {summary?.incompleteOrdersCount} заявк.
                  </div>
                )}
              </div>
            </div>
          </div>

          {!teamOrders && role !== EmployeeRole.ADMIN && <div className="flex shrink-0 items-center">
            <Button
              variant="primary"
              disabled={isReadOnlyShift || (ownOrders && !shift) || createOrderMut.isPending}
              title={!shift ? 'Начните смену для создания заявок' : undefined}
              onClick={() => createOrderMut.mutate()}
              className="workspace-press w-full h-[40px] px-5 text-[13px] font-bold"
            >
              <Plus className="w-4 h-4" />
              Новая заявка
            </Button>

          </div>}
        </div>

        {/* Панель фильтров и экспорта */}
        {isReadOnlyShift && (
          <div className="px-5 py-2 border-b border-border bg-elevated/60 flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-secondary">
            <span>
              Смена не активна (завершена). Просмотр заявок, аналитики и экспорт отчётов доступны в режиме только чтения. Для продолжения работы начните новую смену.
            </span>
            {shiftScope === 'current' && (
              <button
                type="button"
                onClick={() => setShiftScope('all')}
                className="text-accent hover:underline font-medium shrink-0"
              >
                Показать прошлые смены →
              </button>
            )}
          </div>
        )}
        <div className={cn('sheet-toolbar', isManager && 'manager-toolbar')}>
          <div className="sheet-tools" data-expanded={filtersOpen}>
            <div className="order-0 relative">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                aria-label="Поиск заявок"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isManager ? 'Поиск по ID, VH-…, ФИО, тел.' : 'Поиск: №, ID, ФИО, тел...'}
                title={isManager ? 'Вставьте внутренний ID вида VH-100001, чтобы найти все части заявки за все смены' : undefined}
                className="h-9 pl-8 text-[12px] bg-surface"
              />
            </div>

            <Button size="sm" className="filter-toggle md:hidden" aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((open) => !open)}>
              <Filter className="h-4 w-4" /> Фильтры{filterCount ? ' · ' + filterCount : ''}
            </Button>
            <select
              aria-label="Аккаунт"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-[12px] text-text-primary"
            >
              <option value="">Все аккаунты</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Источник"
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-[12px] text-text-primary"
            >
              <option value="">Все источники</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Статус"
              value={statusId}
              onChange={(e) => setStatusId(e.target.value)}
              className="h-9 rounded-md border border-border bg-surface px-2.5 text-[12px] text-text-primary"
            >
              <option value="">Все статусы</option>
              {statuses.map((st) => (
                <option
                  key={st.id}
                  value={st.id}
                  style={{ color: getDictOptionColor(st.color) }}
                >
                  ● {st.name}
                </option>
              ))}
            </select>

            {isManager && (
              <>
                {!ownOrders && <select
                  aria-label="Сотрудник"
              value={employeeId}
                  onChange={(e) => { setEmployeeId(e.target.value); if (teamOrders && !e.target.value) setShiftScope('all'); }}
                  className="h-9 rounded-md border border-border bg-surface px-2.5 text-[12px] text-text-primary"
                >
                  <option value="">Все сотрудники</option>
                  {(employees ?? []).filter((emp) => !teamOrders || emp.id !== currentEmployeeId).map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.displayName}
                    </option>
                  ))}
                </select>}
                <select
                  aria-label="Смена"
              value={shiftScope}
                  onChange={(e) => setShiftScope(e.target.value as 'current' | 'all')}
                  className="h-9 rounded-md border border-border bg-surface px-2.5 text-[12px] text-text-primary"
                >
                  <option value="all">Все смены</option>
                  {(!teamOrders || employeeId) && <option value="current">Текущая смена</option>}
                </select>
              </>
            )}
          </div>
          <div className="sheet-actions">
            <Button
              size="sm"
              variant="secondary"
              disabled={!sheetData || (onlyLost ? sheetData.totalItems === 0 : summary?.ordersCount === 0)}
              onClick={async () => {
                try {
                  const exportData = await api.get<SheetOrdersResponse>(
                    `/sheet-orders?${params.toString()}`,
                  );
                  const tsv = formatSheetOrdersForClipboard(exportData.items);
                  if (!tsv) {
                    pushToast({ title: 'Нет заявок для копирования', variant: 'default' });
                    return;
                  }
                  if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(tsv);
                  } else {
                    const ta = document.createElement('textarea');
                    ta.value = tsv;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                  }
                  pushToast({
                    title: 'Отчёт скопирован',
                    description: `Скопировано заявок: ${exportData.items.length}. Вставьте в столбец «ID Заявки» (Ctrl+V).`,
                    variant: 'success',
                  });
                } catch (error) {
                  pushToast({
                    title: 'Не удалось скопировать отчёт',
                    description: error instanceof Error ? error.message : undefined,
                    variant: 'danger',
                  });
                }
              }}
              className="h-9"
            >
              <Copy className="w-3.5 h-3.5" />
              Скопировать отчёт
            </Button>

            {isManager && (
              <Button
                size="sm"
                variant="secondary"
                disabled={exportingReport || !sheetData || (onlyLost ? sheetData.totalItems === 0 : summary?.ordersCount === 0)}
                onClick={async () => {
                  setExportingReport(true);
                  try {
                    const { exportSheetReportXlsx } = await import('../shared/lib/export');
                    const exportData = await api.get<SheetOrdersResponse>(`/sheet-orders?${params.toString()}`);
                    const exportOrders = exportData.items;
                    const merchantGroupMap: Record<string, string> = {};
                    for (const m of merchants) {
                      const grp = m.groupName?.trim() || m.name;
                      merchantGroupMap[m.id] = grp;
                      merchantGroupMap[m.name] = grp;
                    }
                    const exportSummary = onlyLost
                      ? aggregateVhodAnalytics(exportOrders, merchantGroupMap)
                      : exportData.summary;
                    exportSheetReportXlsx(
                      exportOrders,
                      exportSummary,
                      employeeName,
                      onlyLost ? 'Фильтр: Потеряшки' : undefined,
                    );
                  } catch (error) {
                    pushToast({ title: 'Не удалось скачать отчёт', description: error instanceof Error ? error.message : undefined, variant: 'danger' });
                  } finally {
                    setExportingReport(false);
                  }
                }}
                className="h-9"
              >
                <Download className="w-3.5 h-3.5" />
                {exportingReport ? 'Подготовка отчёта...' : 'Отчёт .xlsx'}
              </Button>
            )}

            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAnalyticsOpen(true)}
              title="Сводка по площадкам/мерчам и источникам (постоянникам)"
              className="h-9"
            >
              <BarChart3 className="w-3.5 h-3.5 text-accent" />
              Аналитика
            </Button>

            {ordersWithPayments.length > 0 && !compactView && (
              <Button
                size="sm"
                variant="secondary"
                onClick={toggleAllPayments}
                title="Свернуть или развернуть все платежи под строками"
                className={cn('h-9', 'hidden lg:inline-flex')}
              >
                {allPaymentsExpanded ? (
                  <ChevronsDownUp className="w-3.5 h-3.5 text-accent" />
                ) : (
                  <ChevronsUpDown className="w-3.5 h-3.5 text-text-muted" />
                )}
                {allPaymentsExpanded ? 'Свернуть чеки' : 'Развернуть чеки'}
              </Button>
            )}

            <Button
              size="sm"
              variant={onlyLost ? 'danger' : 'secondary'}
              onClick={() => setOnlyLost((v) => !v)}
              title="Показать только заявки с потеряшками"
              className={cn(
                'h-9',
                onlyLost
                  ? 'bg-critical hover:brightness-110 text-white border-danger'
                  : totalLostPaymentsCount > 0 && 'border-danger/60 text-danger hover:bg-danger/15',
              )}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Потеряшки
              {totalLostPaymentsCount > 0 && (
                <span
                  className={cn(
                    'ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums',
                    onlyLost ? 'bg-white/20 text-white' : 'bg-danger/20 text-danger',
                  )}
                >
                  {totalLostPaymentsCount}
                </span>
              )}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onClick={() => navigate('/handovers')}
              title="Открыть раздел «Передачки»"
              className={cn(
                'h-9',
                handoversBadgeCount > 0 && 'border-accent/60 text-accent hover:bg-accent/15',
              )}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Передачки
              {handoversBadgeCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums bg-accent/25 text-accent">
                  {handoversBadgeCount}
                </span>
              )}
            </Button>

          </div>

          <div className="sheet-view flex items-center gap-3">
            {isManager && (
              <div role="group" aria-label="Вид таблицы" className="hidden lg:flex items-center rounded-md border border-border bg-surface p-0.5 text-[11px]">
                <button type="button" aria-pressed={compactView} onClick={() => setCompactView(true)} className={cn('rounded px-2.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', compactView ? 'tab-active font-bold text-text-primary' : 'text-text-secondary hover:text-text-primary')}>Кратко</button>
                <button type="button" aria-pressed={!compactView} onClick={() => setCompactView(false)} className={cn('rounded px-2.5 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', !compactView ? 'tab-active font-bold text-text-primary' : 'text-text-secondary hover:text-text-primary')}>Все поля</button>
              </div>
            )}
          <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
            {patchOrderMut.isPending || isFetching ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                <span>Сохранение...</span>
              </>
            ) : isError ? (
              <button
                type="button"
                onClick={() => void refetch()}
                className="inline-flex items-center gap-1.5 text-danger hover:underline"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Ошибка загрузки · Повторить</span>
              </button>
            ) : !syncConnected ? (
              <span className="inline-flex items-center gap-1.5 text-warning">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Нет связи / переподключение...</span>
              </span>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                <span>Синхронизировано</span>
              </>
            )}
          </div>
          </div>
        </div>

        {internalLookup && (
          <div className="px-4 py-1.5 text-xs text-text-secondary" role="status">
            Внутренний ID <strong className="font-mono">{debouncedSearch.trim().toUpperCase()}</strong> · Все сотрудники и смены. Другие фильтры временно отключены.
          </div>
        )}
        {/* Основная интерактивная таблица в стиле финтех-терминала (адаптирована под ширину экрана) */}
        <div className="sheet-rows flex-1 overflow-auto bg-bg">
          <div className="space-y-2 lg:hidden">
            {isLoading ? <p className="p-4 text-sm text-text-muted">Загрузка заявок…</p> : orders.length === 0 ? <p className="p-4 text-sm text-text-muted">Заявок по выбранным фильтрам нет.</p> : orders.map((order) => (
              <article key={order.id} className="rounded-lg border border-border bg-surface p-3">
                <button type="button" onClick={() => openOrder(order.id, 'info')} className="w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent rounded">
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <strong>Заявка №{visibleNumber(order)}</strong>
                      {order.internalId && <span className="text-[12px] font-semibold tabular-nums text-accent">{order.internalId}</span>}
                    </span>
                    <span className={cn('rounded-full border px-2 py-0.5 text-xs', getDictBadgeClass(order.statusColor))}>
                      {order.handoverState === 'TRANSFERRED' ? 'Передана' : order.statusName ?? 'Без статуса'}
                    </span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <OrderElapsed order={order} />
                    {order.externalId && <span className="break-all text-xs text-accent">{order.externalId}</span>}
                  </span>
                  {isManager && <span className="mt-1 block text-xs text-text-secondary">{order.employeeName}</span>}
                  <span className="mt-2 block break-words text-sm">{order.fullName || 'ФИО не указано'}</span>
                  <span className="mobile-totals">
                    <span>Сумма<strong>{formatRub(order.rubAmount)}</strong></span>
                    <span>{Number(order.remainingRub) < 0 ? 'Перелив' : 'Остаток'}<strong className={Number(order.remainingRub) !== 0 ? 'text-warning' : 'text-success'}>{formatRub(Math.abs(Number(order.remainingRub)))}</strong></span>
                    <span>Прибыль<strong>{formatUsdt(order.profitUsdt)}</strong></span>
                  </span>
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button type="button" onClick={() => openOrder(order.id, 'payments')}
                    className="ml-auto order-last flex items-center gap-1.5 rounded-sm border border-border bg-elevated px-2 py-1 text-xs font-bold text-accent">
                    <Receipt className="h-3 w-3" /> Чеки · {order.payments.length}
                  </button>
                  {order.phone && (
                    <button type="button" onClick={() => copyField(order.phone!, 'Телефон')} className="inline-flex items-center gap-1 rounded py-1 text-xs text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Скопировать телефон ${order.phone}`}>
                      <Copy className="h-3 w-3" />{order.phone}
                    </button>
                  )}
                  {order.fullName && (
                    <button type="button" onClick={() => copyField(order.fullName!, 'ФИО')} className="inline-flex items-center gap-1 rounded py-1 text-xs text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Скопировать ФИО ${order.fullName}`}>
                      <Copy className="h-3 w-3" />ФИО
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {isManager && compactView && (
            <div className="compact-orders hidden lg:block rounded-lg border border-border bg-surface overflow-x-auto">
              <table className="data-grid w-full table-fixed border-collapse text-[12px]">
                <colgroup>
                  <col style={{ width: '13%' }} /><col style={{ width: '16%' }} /><col style={{ width: '13%' }} />
                  <col style={{ width: '12%' }} /><col style={{ width: '12%' }} /><col style={{ width: '8%' }} />
                  <col style={{ width: '9%' }} /><col style={{ width: '7%' }} /><col style={{ width: '10%' }} />
                </colgroup>
                <thead className="sticky top-0 z-10 border-b border-border bg-elevated text-left text-[11px] font-medium text-text-secondary">
                  <tr>
                    <th scope="col" className="px-2 py-2.5">Заявка / сотрудник</th>
                    <th scope="col" className="px-2 py-2.5">Получатель / телефон</th>
                    <th scope="col" className="px-2 py-2.5">Источник / аккаунт</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Сумма / курс</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Оплачено / остаток</th>
                    <th scope="col" className="px-2 py-2.5 text-right">Прибыль</th>
                    <th scope="col" className="px-2 py-2.5">Статус</th>
                    <th scope="col" className="px-2 py-2.5 text-center">Чеки</th>
                    <th scope="col" className="px-2 py-2.5"><span className="compact-note-label">Комментарий</span><span className="compact-note-short" title="Комментарий">Комм.</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoading ? (
                    <tr><td colSpan={9} className="px-4 py-10 text-center text-text-muted">Загрузка заявок…</td></tr>
                  ) : orders.length === 0 ? (
                    <tr><td colSpan={9} className="px-4 py-10 text-center text-text-muted">Заявок по выбранным фильтрам нет.</td></tr>
                  ) : orders.map((order) => {
                    const lostCount = order.payments.filter((payment) => payment.status === SheetPaymentStatus.LOST).length;
                    return (
                      <tr key={order.id} onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest('button, input, select, textarea, a')) return;
                        openOrder(order.id, 'info');
                      }} className="cursor-pointer align-top hover:bg-hover transition-colors">
                        <td className="px-2 py-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <button type="button" onClick={() => openOrder(order.id, 'info')} className="font-semibold text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Открыть заявку №${visibleNumber(order)}`}>№{visibleNumber(order)}</button>
                            <OrderElapsed order={order} />
                          </div>
                          {order.externalId && <div className="mt-1 break-all font-mono text-[11px] text-text-secondary" title={order.externalId}>{order.externalId}</div>}
                          <div className="mt-1 break-words text-[11px] text-text-secondary">{order.employeeName}</div>
                        </td>
                        <td className="px-2 py-3">
                          <div className="break-words font-bold text-text-primary">{order.fullName || '—'}</div>
                          {order.phone && <button type="button" onClick={() => copyField(order.phone!, 'Телефон')} className="mt-1 block break-all text-left text-[11px] text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label={`Скопировать телефон ${order.phone}`}>{order.phone}</button>}
                          {order.bankName && <div className="mt-1 break-words text-[11px] text-text-muted">{order.bankName}</div>}
                        </td>
                        <td className="px-2 py-3">
                          <div className="break-words text-text-primary">{order.sourceName || '—'}</div>
                          <div className="mt-1 break-words text-[11px] text-text-secondary">{order.accountName || '—'}</div>
                        </td>
                        <td className="break-words px-2 py-3 text-right tabular-nums">
                          <div className="font-semibold text-text-primary">{formatRub(order.rubAmount)}</div>
                          <div className="mt-1 text-[11px] text-text-secondary">{formatUsdt(order.usdtAmount)}</div>
                          <div className="mt-1 text-[11px] text-text-muted">Курс {order.rate}</div>
                        </td>
                        <td className="break-words px-2 py-3 text-right tabular-nums">
                          <div className="text-text-secondary">{formatRub(order.paidRub)}</div>
                          <div className={cn('mt-1 font-medium', Number(order.remainingRub) !== 0 ? 'text-warning' : 'text-success')}>{Number(order.remainingRub) < 0 ? 'Перелив ' : ''}{formatRub(Math.abs(Number(order.remainingRub)))}</div>
                        </td>
                        <td className="break-words px-2 py-3 text-right tabular-nums">
                          <span className={cn('font-medium', order.hasIncompleteCalculation ? 'text-warning' : Number(order.profitUsdt) < 0 ? 'text-danger' : 'text-success')} title={order.hasIncompleteCalculation ? 'Расчёт неполон: проверьте площадку и коэффициент' : undefined}>
                            {order.hasIncompleteCalculation ? '⚠ ' : ''}{formatUsdt(order.profitUsdt).replace('USDT', '$')}
                          </span>
                        </td>
                        <td className="px-2 py-3"><span className={cn('inline-block max-w-full break-words rounded-md border px-1.5 py-1 text-[11px] font-medium', getDictBadgeClass(order.statusColor))}>{order.statusName || '—'}</span></td>
                        <td className="px-2 py-3 text-center">
                          <button type="button" onClick={() => openOrder(order.id, 'payments')} className={cn('receipt-count rounded-sm border px-2 py-1 text-[11px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', lostCount > 0 ? 'border-danger bg-critical text-white' : 'border-border bg-elevated text-text-primary hover:bg-hover')} aria-label={`Открыть платежи заявки №${visibleNumber(order)}${lostCount ? `, потеряшек: ${lostCount}` : ''}`}>{order.payments.length}</button>
                        </td>
                        <td className="px-2 py-3 text-[11px] text-text-secondary">
                          {order.comment && <div className="line-clamp-3 break-words" title={order.comment}>{order.comment}</div>}
                          {order.handoverComment && <div className="mt-1 line-clamp-3 break-words text-accent" title={order.handoverComment}>{order.handoverComment}</div>}
                          {!order.comment && !order.handoverComment && '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className={cn('order-grid rounded-lg border border-border bg-surface overflow-x-auto', isManager && compactView ? 'hidden' : 'hidden lg:block')}>
          <table className={cn('data-grid full-orders w-full table-fixed border-collapse text-[12px] manager-orders', !isManager && 'own-orders')}>
            <thead className="sticky top-0 z-10 bg-elevated/95 border-b border-border text-[11px] font-medium text-text-secondary">
              <tr>
                <th data-field="number" className="px-1 py-2 text-center w-[32px]" title={useGlobalNumber ? "Сквозной номер заявки" : "Номер заявки в смене"}>№</th>
                <th data-field="external" className="px-1 py-2 text-left w-[120px]">ID</th>
                {isManager && <th data-field="employee" className="px-1 py-2 text-left">Сотрудник</th>}
                <th data-field="elapsed" title="Время с момента создания заявки">В работе</th>
                <th data-field="account" className="px-1 py-2 text-left w-[116px]">Аккаунт</th>
                <th data-field="source" className="px-1 py-2 text-left w-[92px]">Источник</th>
                <th data-field="telegram" className="px-1 py-2 text-left w-[80px]">ТГ / ID</th>
                <th data-field="phone" className="px-1 py-2 text-left w-[145px]">Телефон</th>
                <th data-field="name" className="px-1 py-2 text-left w-[155px]">ФИО</th>
                <th data-field="comment" className="px-1 py-2 text-left w-[160px]">Комментарий</th>
                <th data-field="bank" className="px-1 py-2 text-left w-[88px]">Банк</th>
                <th data-field="rate" className="px-1 py-2 text-right w-[66px]">Курс</th>
                <th data-field="amount" className="px-1 py-2 text-right w-[90px]">Сумма ₽</th>
                <th data-field="usdt" className="px-1 py-2 text-right w-[72px]">USDT</th>
                <th data-field="remaining" className="px-1 py-2 text-right w-[100px]">{isManager ? 'Остаток' : 'Ост.'}</th>
                <th data-field="profit" className="px-1 py-2 text-right w-[76px]">{isManager ? 'Прибыль' : 'Приб. $'}</th>
                <th data-field="status" className="px-1 py-2 text-left w-[134px]">Статус</th>
                <th data-field="time" className="px-1 py-2 text-center w-[46px]">Изм.</th>
                <th data-field="payments" className="px-1.5 py-2 text-center w-[90px]">{isManager ? 'Чеки' : 'Платежи'}</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={tableColCount} className="px-4 py-10 text-center text-text-muted">Загрузка заявок...</td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={tableColCount} className="px-4 py-10 text-center text-text-muted">
                    Заявок по выбранным фильтрам нет.
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const readOnlyOrder = order.handoverState === 'TRANSFERRED' || (!isManager && (isReadOnlyShift || order.shiftStatus === ShiftStatus.FINISHED));
                  const lockedAmounts = readOnlyOrder || (order.statusWorkflowName ?? order.statusName)?.trim().toLowerCase() === 'релиз';
                  const isSelected = order.id === selectedOrderId;
                  const isPaymentsExpanded = Boolean(expandedPaymentOrderIds[order.id]);
                  const lostPaymentsCount = order.payments.filter(
                    (p) => p.status === SheetPaymentStatus.LOST,
                  ).length;
                  const hasLost = lostPaymentsCount > 0;
                  const remaining = Number(order.remainingRub);
                  const updatedTime = new Date(order.updatedAt).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const selectedBankObj = banks.find((b) => b.id === order.bankId);
                  const isOtherBank = selectedBankObj?.name === 'Другое' || selectedBankObj?.name === 'Другой';

                  return (
                    <Fragment key={order.id}>
                    <tr
                      onClick={(event) => {
                        if (event.target instanceof Element && event.target.closest('button, input, select, textarea, a, [role="button"]')) return;
                        openOrder(order.id, 'info');
                      }}
                      className={cn(
                        'order-line cursor-pointer border-b border-border hover:bg-elevated/60 transition-colors',
                        isSelected && 'ring-1 ring-inset ring-accent/70 bg-accent/10',
                      )}
                    >
                      <td data-field="number" className="px-1 py-1 text-center tabular-nums font-medium text-text-muted">
                        <button
                          type="button"
                          onClick={() => openOrder(order.id, 'info')}
                          aria-label={`Открыть заявку №${visibleNumber(order)}`}
                          className="hover:text-accent hover:underline"
                          title="Открыть полную карточку заявки"
                        >
                          {visibleNumber(order)}
                        </button>
                      </td>
                      <td data-field="external" className="px-0.5 py-2">
                        <EditableCell
                          readOnly={readOnlyOrder}
                          label="ID заявки"
                          value={order.externalId}
                          placeholder="ID"
                          className="font-mono text-[11px] text-accent/90 px-1"
                          onCommit={(val) =>
                            patchOrderMut.mutate({ id: order.id, patch: { externalId: val } })
                          }
                        />
                      </td>
                      {isManager && (
                        <td data-field="employee" className="px-1 py-2">
                          <div className="truncate text-[12px] text-text-primary" title={order.employeeName}>
                            {order.employeeName}
                          </div>
                        </td>
                      )}
                      <td data-field="elapsed"><OrderElapsed order={order} /></td>
                      <td data-field="account" className="px-0.5 py-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <Wallet className="w-3 h-3 text-warning shrink-0" />
                          <select
                            disabled={readOnlyOrder}
                            aria-label="Аккаунт заявки"
                            title={order.accountName ?? undefined}
                            value={order.accountId ?? ''}
                            onChange={(e) =>
                              patchOrderMut.mutate({
                                id: order.id,
                                patch: { accountId: e.target.value || null },
                              })
                            }
                            className="w-full min-w-0 truncate h-[26px] rounded-md bg-transparent px-0.5 text-[11px] text-text-primary focus:bg-surface focus:outline-none"
                          >
                            <option value="">—</option>
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td data-field="source" className="px-0.5 py-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <Send className="w-3 h-3 text-info shrink-0" />
                          <select
                            disabled={readOnlyOrder}
                            aria-label="Источник заявки"
                            title={order.sourceName ?? undefined}
                            value={order.sourceId ?? ''}
                            onChange={(e) =>
                              patchOrderMut.mutate({
                                id: order.id,
                                patch: { sourceId: e.target.value || null },
                              })
                            }
                            className="w-full min-w-0 truncate h-[26px] rounded-md bg-transparent px-0.5 text-[11px] text-text-primary focus:bg-surface focus:outline-none"
                          >
                            <option value="">—</option>
                            {sources.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td data-field="telegram" className="px-0.5 py-0.5">
                        <div className="flex flex-col">
                          <EditableCell
                            readOnly={readOnlyOrder}
                            label="Telegram"
                          value={order.telegram}
                            placeholder="@tg"
                            className="h-[18px] text-[11px] px-1"
                            onCommit={(val) =>
                              patchOrderMut.mutate({ id: order.id, patch: { telegram: val } })
                            }
                          />
                          <EditableCell
                            readOnly={readOnlyOrder}
                            label="Telegram ID"
                          value={order.telegramId}
                            placeholder="TG ID"
                            className="h-[16px] text-[10px] text-text-muted tabular-nums px-1"
                            onCommit={(val) =>
                              patchOrderMut.mutate({ id: order.id, patch: { telegramId: val } })
                            }
                          />
                        </div>
                      </td>
                      <td data-field="phone" className="px-0.5 py-2">
                        <div className="flex items-center gap-0.5 min-w-0">
                          <div className="flex-1 min-w-0">
                            <EditableCell
                              readOnly={readOnlyOrder}
                              label="Телефон"
                          value={order.phone}
                              placeholder="+7..."
                              className="text-[11px] px-1"
                              onCopy={(value) => copyField(value, 'Телефон')}
                              onCommit={(val) =>
                                patchOrderMut.mutate({ id: order.id, patch: { phone: val } })
                              }
                            />
                          </div>
                          {order.phones.length > 1 && (
                            <button
                              type="button"
                              data-phone-menu="trigger"
                              aria-expanded={openPhonesOrderId === order.id}
                              aria-label={`Показать все номера и ФИО заявки ${visibleNumber(order)}: ${order.phones.length}`}
                              onClick={(event) => {
                                if (openPhonesOrderId === order.id) {
                                  setOpenPhonesOrderId(null);
                                  return;
                                }
                                const rect = event.currentTarget.getBoundingClientRect();
                                const menuHeight = Math.min(340, window.innerHeight - 24);
                                setPhoneMenuPosition({
                                  top: rect.bottom + 8 + menuHeight <= window.innerHeight
                                    ? rect.bottom + 6
                                    : Math.max(12, rect.top - menuHeight - 6),
                                  left: Math.max(12, Math.min(rect.left - 260, window.innerWidth - 332)),
                                });
                                setOpenPhonesOrderId(order.id);
                              }}
                              className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm border border-accent/30 bg-accent/10 text-accent text-[10px] font-semibold hover:bg-accent/20 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                              title="Показать все номера и ФИО"
                            >
                              +{order.phones.length - 1}
                              <ChevronDown className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td data-field="name" className="px-0.5 py-2">
                        <EditableCell
                          readOnly={readOnlyOrder}
                          label="ФИО"
                          value={order.fullName}
                          placeholder="ФИО"
                          className="text-[11px] px-1"
                          onCopy={(value) => copyField(value, 'ФИО')}
                          onCommit={(val) =>
                            patchOrderMut.mutate({ id: order.id, patch: { fullName: val } })
                          }
                        />
                      </td>
                      <td data-field="comment" className={cn("px-1 py-2", !order.comment && !order.handoverComment && "hidden")}>
                        {order.comment || order.handoverComment ? (
                          <div className="space-y-0.5">
                            {order.comment && (
                              <div className="flex items-start gap-1 text-[12px] leading-5 text-text-secondary" title={order.comment}>
                                <MessageSquareText className="mt-0.5 h-3 w-3 shrink-0 text-text-muted" />
                                <span className="line-clamp-2 break-words">{order.comment}</span>
                              </div>
                            )}
                            {order.handoverComment && (
                              <div className="line-clamp-2 break-words rounded-sm bg-accent/12 px-1.5 py-0.5 text-[12px] leading-5 text-accent" title={order.handoverComment}>
                                Передача: {order.handoverComment}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-text-muted">—</span>
                        )}
                      </td>
                      <td data-field="bank" className="px-0.5 py-2">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <select
                            disabled={readOnlyOrder}
                            aria-label="Банк заявки"
                            title={order.bankName ?? undefined}
                            value={order.bankId ?? ''}
                            onChange={(e) => {
                              const nextId = e.target.value || null;
                              const b = banks.find((x) => x.id === nextId);
                              patchOrderMut.mutate({
                                id: order.id,
                                patch: {
                                  bankId: nextId,
                                  bankName: b?.name === 'Другое' || b?.name === 'Другой' ? b.name : b?.name ?? null,
                                },
                              });
                            }}
                            className="w-full min-w-0 truncate h-[26px] rounded-md bg-transparent px-0.5 text-[11px] text-text-primary focus:bg-surface focus:outline-none"
                          >
                            <option value="">—</option>
                            {banks.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                          {isOtherBank && (
                            <EditableCell
                              readOnly={readOnlyOrder}
                              value={order.bankName === 'Другое' || order.bankName === 'Другой' ? '' : order.bankName}
                              placeholder="Банк"
                              className="h-[20px] text-[10px] bg-surface/60 px-1"
                              onCommit={(val) =>
                                patchOrderMut.mutate({
                                  id: order.id,
                                  patch: { bankId: order.bankId, bankName: val || selectedBankObj?.name || 'Другой' },
                                })
                              }
                            />
                          )}
                        </div>
                      </td>
                      <td data-field="rate" className="px-0.5 py-2">
                        <EditableCell
                          readOnly={lockedAmounts}
                          label="Курс"
                          value={Number(order.rate) > 0 ? order.rate : ''}
                          placeholder="—"
                          numeric
                          className="text-[11px] px-1"
                          onCommit={(val) => {
                            if (val) patchOrderMut.mutate({ id: order.id, patch: { rate: val } });
                          }}
                        />
                      </td>
                      <td data-field="amount" className="px-0.5 py-1 font-semibold">
                        <EditableCell
                          readOnly={lockedAmounts}
                          label="Сумма заявки"
                          displayValue={Number(order.rubAmount).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}
                          value={order.rubAmount}
                          numeric
                          className="text-[11px] px-1"
                          onCommit={(val) => {
                            if (val) patchOrderMut.mutate({ id: order.id, patch: { rubAmount: val } });
                          }}
                        />
                      </td>
                      <td data-field="usdt" className="px-1 py-1 text-right tabular-nums text-[11px] text-text-secondary">
                        {Number(order.usdtAmount).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td data-field="remaining"
                        className={cn(
                          'px-1 py-1 text-right tabular-nums text-[11px] font-medium truncate',
                          remaining !== 0 ? 'text-warning' : 'text-success',
                        )}
                        title={`${remaining < 0 ? 'Перелив' : 'Остаток'} ${formatRub(Math.abs(remaining))}`}
                      >
                        {remaining.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽
                      </td>
                      <td data-field="profit"
                        className={cn(
                          'px-1 py-1 text-right tabular-nums text-[11px] font-semibold truncate',
                          order.hasIncompleteCalculation
                            ? 'text-warning'
                            : Number(order.profitUsdt) > 0
                              ? 'text-success'
                              : Number(order.profitUsdt) < 0
                                ? 'text-danger'
                                : 'text-text-muted',
                        )}
                        title={
                          order.hasIncompleteCalculation
                            ? 'У одного из проведённых платежей не указана площадка — расчёт неполный'
                            : undefined
                        }
                      >
                        {order.hasIncompleteCalculation ? '⚠ ' : ''}
                        {Number(order.profitUsdt).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $
                      </td>
                      <td data-field="status" className="px-0.5 py-2">
                        <select
                            disabled={readOnlyOrder || patchOrderMut.isPending}
                          aria-label="Статус заявки"
                          title={order.statusName ?? undefined}
                            value={order.statusId ?? ''}
                          onChange={(e) =>
                            patchOrderMut.mutate({
                              id: order.id,
                              patch: { statusId: e.target.value || null },
                            })
                          }
                          className={cn(
                            'w-full min-w-0 truncate h-[24px] rounded-full border px-1.5 text-[10.5px] font-medium focus:outline-none',
                            getDictBadgeClass(order.statusColor),
                          )}
                        >
                          {statuses.map((st) => (
                            <option
                              key={st.id}
                              value={st.id}
                              style={{ color: getDictOptionColor(st.color) }}
                            >
                              ● {st.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td data-field="time" className="px-0.5 py-1 text-center text-[11px] text-text-muted tabular-nums">
                        {updatedTime}
                      </td>
                      <td data-field="payments" className="px-1 py-2">
                        {order.payments.length > 0 ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => toggleOrderPayments(order.id)}
                              aria-expanded={isPaymentsExpanded}
                              aria-label={'Чеки заявки №' + visibleNumber(order) + ' · ' + order.payments.length}
                              className={cn(
                                'workspace-press flex-1 h-[26px] px-1 rounded-md border text-[11px] font-medium flex items-center justify-center gap-0.5 transition-colors tabular-nums',
                                hasLost
                                  ? 'border-danger bg-critical text-white hover:brightness-110 font-semibold'
                                  : isPaymentsExpanded
                                    ? 'border-accent/60 bg-accent/15 text-accent'
                                    : 'border-border bg-elevated/70 text-text-primary hover:bg-hover',
                              )}
                              title={
                                hasLost
                                  ? `Есть потеряшка (${lostPaymentsCount})! Оплачено ${formatRub(order.paidRub)}`
                                  : `Оплачено ${formatRub(order.paidRub)}. Нажмите, чтобы ${isPaymentsExpanded ? 'свернуть' : 'развернуть'} платежи`
                              }
                            >
                              {isPaymentsExpanded ? (
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3 h-3 shrink-0" />
                              )}
                              <Receipt className="h-3 w-3 shrink-0" /><span className="font-bold">{order.payments.length}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openOrder(order.id, 'payments')}
                              className="w-[24px] h-[26px] shrink-0 rounded-md border border-border/70 bg-elevated/60 hover:bg-hover hover:border-accent/60 text-text-muted hover:text-accent flex items-center justify-center"
                              title="Добавить или изменить платежи"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={lockedAmounts}
                            onClick={() => {
                              setExpandedPaymentOrderIds((prev) => ({ ...prev, [order.id]: true }));
                              setAddingPaymentOrderIds((prev) => ({ ...prev, [order.id]: true }));
                            }}
                            className="workspace-press w-full h-[28px] rounded-md border border-border bg-elevated text-[11px] font-medium text-accent hover:bg-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            + Чек
                          </button>
                        )}
                      </td>
                    </tr>
                    {(isPaymentsExpanded && (order.payments.length > 0 || addingPaymentOrderIds[order.id])) && (
                      <tr className="bg-elevated border-b border-border">
                        <td colSpan={tableColCount} className="px-3 sm:px-5 py-3">
                          <div className="workspace-payment-enter inline-receipts sticky left-0 max-w-full space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[12px] font-medium text-text-secondary tabular-nums">
                                Чеки №{visibleNumber(order)} · Оплачено: {formatRub(order.paidRub)} · {Number(order.remainingRub) < 0 ? 'Перелив' : 'Остаток'} {formatRub(Math.abs(Number(order.remainingRub)))}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {!addingPaymentOrderIds[order.id] && !lockedAmounts && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAddingPaymentOrderIds((prev) => ({ ...prev, [order.id]: true }))
                                    }
                                    className="h-[24px] px-2.5 rounded-md border border-accent/50 bg-accent/10 text-accent text-[11px] font-medium hover:bg-accent/20"
                                  >
                                    + Добавить чек
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openOrder(order.id, 'payments')}
                                  className="h-[24px] px-2 rounded-md border border-border text-text-secondary hover:text-text-primary text-[11px]"
                                >
                                  Полная карточка
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAddingPaymentOrderIds((prev) => ({ ...prev, [order.id]: false }));
                                    toggleOrderPayments(order.id);
                                  }}
                                  className="h-[24px] px-2 rounded-md border border-border text-text-muted hover:text-text-primary text-[11px]"
                                >
                                  Свернуть
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              {order.payments.map((p, pIdx) => (
                                <InlinePaymentRow
                                  key={p.id}
                                  order={order}
                                  payment={p}
                                  index={pIdx}
                                  merchants={merchants}
                                  disabled={
                                    readOnlyOrder ||
                                    patchPaymentMut.isPending ||
                                    togglePaymentStatusMut.isPending
                                  }
                                  onSave={(patch) =>
                                    patchPaymentMut.mutate({ orderId: order.id, paymentId: p.id, patch })
                                  }
                                  onRequestLost={() =>
                                    setLostDraft({
                                      mode: 'existing',
                                      orderId: order.id,
                                      paymentId: p.id,
                                      preview: {
                                        orderNumber: order.orderNumber,
                                        dailyNumber: order.dailyNumber,
                                        telegram: order.telegram,
                                        telegramId: order.telegramId,
                                        fullName: order.fullName,
                                        requisite: p.requisite || order.phone,
                                        bankName: p.bankName || order.bankName,
                                        merchantName: p.merchantName,
                                        rubAmount: p.rubAmount,
                                        usdtAmount: p.usdtAmount,
                                        initialPlatformOrderId: p.platformOrderId ?? null,
                                        initialComment: p.comment ?? null,
                                      },
                                    })
                                  }
                                  onOpenPanel={() => openOrder(order.id, 'payments')}
                                />
                              ))}
                              {!lockedAmounts && addingPaymentOrderIds[order.id] && (
                                <InlineNewPaymentRow
                                  order={order}
                                  merchants={merchants}
                                  isPending={addPaymentMut.isPending}
                                  onAdd={(payload) => {
                                    if (payload.status === SheetPaymentStatus.LOST) {
                                      const mName =
                                        merchants.find((m) => m.id === payload.merchantId)?.name ?? null;
                                      setLostDraft({
                                        mode: 'new',
                                        orderId: order.id,
                                        newPayload: payload,
                                        preview: {
                                          orderNumber: order.orderNumber,
                                          dailyNumber: order.dailyNumber,
                                          telegram: order.telegram,
                                          telegramId: order.telegramId,
                                          fullName: order.fullName,
                                          requisite: order.phone,
                                          bankName: order.bankName,
                                          merchantName: mName,
                                          rubAmount: payload.rubAmount,
                                          usdtAmount: payload.usdtAmount,
                                        },
                                      });
                                      return;
                                    }
                                    addPaymentMut.mutate({ orderId: order.id, payload });
                                  }}
                                  onCancel={() =>
                                    setAddingPaymentOrderIds((prev) => ({ ...prev, [order.id]: false }))
                                  }
                                />
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
        <div className="sheet-pager shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-2 text-[12px] text-text-secondary">
          <span className="tabular-nums">
            {sheetData?.totalItems
              ? `Показано ${(page - 1) * 50 + 1}–${Math.min(page * 50, sheetData.totalItems)} из ${sheetData.totalItems}`
              : 'Нет заявок'}
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1 || isFetching} onClick={() => setPage((value) => value - 1)}>
              Назад
            </Button>
            <span className="min-w-[44px] md:min-w-[70px] text-center tabular-nums">{page} / {totalPages}</span>
            <Button size="sm" variant="secondary" disabled={page >= totalPages || isFetching} onClick={() => setPage((value) => value + 1)}>
              Далее
            </Button>
          </div>
        </div>
      </div>

      {openPhoneOrder && openPhoneOrder.phones.length > 1 && createPortal(
        <div
          data-phone-menu="panel"
          role="region"
          aria-label={`Номера и ФИО заявки ${visibleNumber(openPhoneOrder)}`}
          className="fixed z-[80] w-[320px] max-w-[calc(100vw-24px)] overflow-hidden rounded-lg border border-border bg-surface shadow-[0_14px_36px_rgba(0,0,0,0.38)]"
          style={{ top: phoneMenuPosition.top, left: phoneMenuPosition.left }}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border bg-elevated/70 px-3 py-2">
            <div>
              <div className="text-[12px] font-semibold text-text-primary">Номера и ФИО · заявка №{visibleNumber(openPhoneOrder)}</div>
              <div className="text-[10px] text-text-muted">Нажмите на номер или ФИО, чтобы скопировать</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenPhonesOrderId(null);
                openOrder(openPhoneOrder.id, 'info');
              }}
              className="shrink-0 rounded-sm px-1.5 py-1 text-[11px] font-medium text-accent hover:bg-accent/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
            >
              Изменить
            </button>
          </div>
          <div className="max-h-[280px] space-y-1 overflow-y-auto p-1.5">
            {openPhoneOrder.phones.map((phone, index) => (
              <div key={phone.id} className="rounded-md border border-border/70 bg-bg/70 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-4 shrink-0 text-[10px] tabular-nums text-text-muted">{index + 1}</span>
                  <button
                    type="button"
                    onClick={() => copyField(phone.phone, 'Телефон')}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-sm px-1 py-0.5 text-left text-[12px] font-semibold tabular-nums text-text-primary hover:bg-hover focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                    title="Скопировать телефон"
                  >
                    <span className="truncate">{phone.phone}</span>
                    <Copy className="h-3 w-3 shrink-0 text-text-muted" />
                  </button>
                </div>
                {(phone.bankName || phone.fullName) && (
                  <div className="ml-6 flex min-w-0 items-center gap-1 text-[10px] text-text-muted">
                    {phone.bankName && <span className="max-w-[110px] shrink-0 truncate" title={phone.bankName}>{phone.bankName}</span>}
                    {phone.bankName && phone.fullName && <span>·</span>}
                    {phone.fullName && (
                      <button
                        type="button"
                        onClick={() => copyField(phone.fullName!, 'ФИО')}
                        className="min-w-0 truncate rounded-sm px-0.5 text-left text-text-secondary hover:bg-hover hover:text-text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
                        title={`${phone.fullName} · Скопировать ФИО`}
                      >
                        {phone.fullName}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}

      {selectedOrder && (
        <Suspense fallback={<div role="status" className="scrim fixed inset-0 z-50 flex items-center justify-center bg-black/40 text-text-primary">Загрузка заявки...</div>}><SheetOrderPanel
          key={selectedOrder.id}
          order={selectedOrder}
          initialTab={panelInitialTab}
          readOnly={selectedOrder.handoverState === 'TRANSFERRED' || (!isManager && (isReadOnlyShift || selectedOrder.shiftStatus === ShiftStatus.FINISHED))}
          statuses={statuses}
          sources={sources}
          accounts={accounts}
          banks={banks}
          merchants={merchants}
          onClose={() => {
            setSelectedOrderId(null);
            if (searchParams.has('orderId')) {
              const next = new URLSearchParams(searchParams);
              next.delete('orderId');
              next.delete('tab');
              setSearchParams(next, { replace: true });
            }
          }}
          onOrderUpdated={() => void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] })}
          onOrderDeleted={() => setSelectedOrderId(null)}
        /></Suspense>
      )}

      <Modal
        open={analyticsOpen}
        onOpenChange={setAnalyticsOpen}
        title="Аналитика смены (площадки и постоянники)"
        description="Распределение прибыли по укрупнённым площадкам (Y = P × X / ∑X) и эффективность по источникам"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          <div>
            <h4 className="text-[12px] font-semibold text-text-primary mb-2">
              Площадки / мерчи (укрупнённые группы СПР)
            </h4>
            <div className="rounded-lg border border-border overflow-x-auto">
              <table className="data-grid w-full text-[12px]">
                <thead className="bg-elevated/70 border-b border-border text-[11px] text-text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Площадка (группа)</th>
                    <th className="px-3 py-2 text-right">Чеков</th>
                    <th className="px-3 py-2 text-right">Оборот $ (по коэф.)</th>
                    <th className="px-3 py-2 text-right">Доля прибыли ($)</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary?.merchantStats ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-4 text-center text-text-muted">
                        Пока нет проведённых платежей
                      </td>
                    </tr>
                  ) : (
                    (summary?.merchantStats ?? []).map((m) => (
                      <tr key={m.groupName} className="border-b border-border/50">
                        <td className="px-3 py-2 font-medium text-text-primary">{m.groupName}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.checksCount}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{m.turnoverUsdt} $</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold text-success">
                          {m.profitShareUsdt} $
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 className="text-[12px] font-semibold text-text-primary mb-2">
              Источники и постоянники (прибыль с постов: {summary?.postsProfitUsdt ?? '0.00'} $)
            </h4>
            <div className="rounded-lg border border-border overflow-x-auto">
              <table className="data-grid w-full text-[12px]">
                <thead className="bg-elevated/70 border-b border-border text-[11px] text-text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Источник</th>
                    <th className="px-3 py-2 text-right">Релизов (Всего)</th>
                    <th className="px-3 py-2 text-right">Оборот заявок $ (N)</th>
                    <th className="px-3 py-2 text-right">Прибыль $</th>
                    <th className="px-3 py-2 text-right">Личная $</th>
                    <th className="px-3 py-2 text-right">Спред %</th>
                    <th className="px-3 py-2 text-right">% оборота</th>
                    <th className="px-3 py-2 text-right">% прибыли</th>
                    <th className="px-3 py-2 text-right">Прибыль/ордер</th>
                  </tr>
                </thead>
                <tbody>
                  {(summary?.sourceStats ?? []).map((s) => (
                    <tr key={s.sourceName} className="border-b border-border/50">
                      <td className="px-3 py-2 font-medium text-text-primary">{s.sourceName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {s.ordersCount}
                        {s.totalOrdersCount !== s.ordersCount && (
                          <span className="text-text-muted text-[10px] ml-1">({s.totalOrdersCount})</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.turnoverUsdt} $</td>
                      <td className="px-3 py-2 text-right tabular-nums text-accent font-medium">{s.profitUsdt} $</td>
                      <td className="px-3 py-2 text-right tabular-nums text-success">{s.personalProfitUsdt} $</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.spreadPercent}%</td>
                      <td className="px-3 py-2 text-right tabular-nums text-text-muted">{s.turnoverSharePercent}%</td>
                      <td className="px-3 py-2 text-right tabular-nums text-text-muted">{s.profitSharePercent}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.profitPerOrderUsdt} $</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Modal>

      <LostCaseModal
        open={Boolean(lostDraft)}
        preview={lostDraft?.preview ?? null}
        isPending={patchPaymentMut.isPending || addPaymentMut.isPending}
        onClose={() => setLostDraft(null)}
        onConfirm={({ platformOrderId, comment }) => {
          if (!lostDraft) return;
          if (lostDraft.mode === 'existing' && lostDraft.paymentId) {
            patchPaymentMut.mutate(
              {
                orderId: lostDraft.orderId,
                paymentId: lostDraft.paymentId,
                patch: {
                  status: SheetPaymentStatus.LOST,
                  platformOrderId,
                  comment,
                },
              },
              { onSuccess: () => setLostDraft(null) },
            );
          } else if (lostDraft.mode === 'new' && lostDraft.newPayload) {
            addPaymentMut.mutate(
              {
                orderId: lostDraft.orderId,
                payload: {
                  ...lostDraft.newPayload,
                  platformOrderId,
                  comment,
                } as any,
              },
              { onSuccess: () => setLostDraft(null) },
            );
          }
        }}
      />
    </div>
  );
}
