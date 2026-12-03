import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, Pencil, RotateCcw, Search, X } from 'lucide-react';
import {
  EmployeeDto,
  EmployeeRole,
  LostClosureDto,
  LostPaymentItemDto,
  LostPaymentsResponseDto,
  OrderMerchantConfigDto,
  PaginatedResponse,
  SheetShiftPeriod,
  formatRub,
  formatUsdt,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, EmptyState, Input, cn } from '../shared/ui/primitives';

const SHIFT_LABELS: Record<SheetShiftPeriod, string> = {
  NIGHT: 'Ночь',
  MORNING: 'Утро',
  EVENING: 'Вечер',
};

interface DictionariesMerchantsResponse {
  merchants: OrderMerchantConfigDto[];
}

export function LostPaymentsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const myId = useWorkspaceStore((s) => s.employeeId);
  const [history, setHistory] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const isManager =
    role === EmployeeRole.ADMIN ||
    role === EmployeeRole.TECH_ADMIN ||
    role === EmployeeRole.TEAM_LEAD;

  const [search, setSearch] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Редактирование комментария / ID на площадке в общем пуле
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editPlatformOrderId, setEditPlatformOrderId] = useState('');
  const [editComment, setEditComment] = useState('');

  // Открытая карточка кейса потеряшки
  const [selectedCase, setSelectedCase] = useState<LostPaymentItemDto | null>(null);
  const [cardPlatformOrderId, setCardPlatformOrderId] = useState('');
  const [cardComment, setCardComment] = useState('');

  // Модалка закрытия кейса («Успех») с итоговым комментарием
  const [closingItem, setClosingItem] = useState<LostPaymentItemDto | null>(null);
  const [closingComment, setClosingComment] = useState('');

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-list-filter'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
  });

  const { data: dicts } = useQuery({
    queryKey: ['dictionaries'],
    queryFn: () => api.get<DictionariesMerchantsResponse>('/dictionaries'),
  });

  const merchants = dicts?.merchants ?? [];

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (employeeId) params.set('employeeId', employeeId);
    if (merchantId) params.set('merchantId', merchantId);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    return params.toString();
  }, [search, employeeId, merchantId, dateFrom, dateTo]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['lost-payments', queryString],
    queryFn: () =>
      api.get<LostPaymentsResponseDto>(
        queryString ? `/sheet-orders/lost-payments?${queryString}` : '/sheet-orders/lost-payments',
      ),
  });

  const items = data?.items ?? [];
  const { data: closurePage, isLoading: isHistoryLoading } = useQuery({
    queryKey: ['lost-payments', 'history', historyPage],
    queryFn: () =>
      api.get<PaginatedResponse<LostClosureDto>>(
        `/sheet-orders/lost-payments/history?page=${historyPage}&pageSize=50`,
      ),
    enabled: history,
  });
  const closures = closurePage?.items ?? [];

  const updateCaseMut = useMutation({
    mutationFn: ({
      paymentId,
      platformOrderId,
      comment,
    }: {
      paymentId: string;
      platformOrderId: string | null;
      comment: string | null;
    }) =>
      api.patch(`/sheet-orders/lost-payments/${paymentId}`, {
        platformOrderId,
        comment,
      }),
    onSuccess: (_res, vars) => {
      setEditingCaseId(null);
      if (selectedCase && selectedCase.id === vars.paymentId) {
        setSelectedCase({
          ...selectedCase,
          platformOrderId: vars.platformOrderId,
          comment: vars.comment,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: 'Кейс обновлён', variant: 'success' });
    },
    onError: (err: Error) =>
      pushToast({
        title: 'Не удалось обновить кейс',
        description: err.message,
        variant: 'danger',
      }),
  });

  const closeMut = useMutation({
    mutationFn: ({ id, comment }: { id: string; comment: string | null }) =>
      api.post(`/sheet-orders/lost-payments/${id}/success`, {
        closingComment: comment,
      }),
    onSuccess: () => {
      setClosingItem(null);
      setClosingComment('');
      void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: 'Потеряшка закрыта', variant: 'success' });
    },
    onError: (err: Error) =>
      pushToast({
        title: 'Не удалось закрыть потеряшку',
        description: err.message,
        variant: 'danger',
      }),
  });

  const summary = data?.summary ?? { totalCount: 0, totalRub: '0.00', totalUsdt: '0.0000' };
  const hasFilters = Boolean(search || employeeId || merchantId || dateFrom || dateTo);

  const resetFilters = () => {
    setSearch('');
    setEmployeeId('');
    setMerchantId('');
    setDateFrom('');
    setDateTo('');
  };

  const openCaseCard = (item: LostPaymentItemDto) => {
    setSelectedCase(item);
    setCardPlatformOrderId(item.platformOrderId ?? '');
    setCardComment(item.comment ?? '');
  };

  const handleOpenOrder = (sheetOrderId: string) => {
    const targetPath = isManager ? '/sheet' : '/';
    navigate(`${targetPath}?orderId=${encodeURIComponent(sheetOrderId)}&tab=payments`);
  };

  const startEditCase = (item: LostPaymentItemDto) => {
    setEditingCaseId(item.id);
    setEditPlatformOrderId(item.platformOrderId ?? '');
    setEditComment(item.comment ?? '');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* Сводка потеряшек */}
      <div className="px-5 pt-4 pb-3 border-b border-border bg-surface/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] bg-rose-500/20 text-rose-400 border border-rose-500/40">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-text-primary flex items-center gap-2">
                Общий пул потеряшек
                <span className="inline-flex items-center rounded-[4px] bg-rose-600/25 border border-rose-500/50 px-1.5 py-0.5 text-[11px] font-medium text-rose-300">
                  {summary.totalCount}
                </span>
              </h2>
              <p className="text-[11px] text-text-muted">
                Кейсы по потеряшкам со всех сотрудников. Можно дописывать комментарий, ID ордера и закрывать.
              </p>
            </div>
          </div>
          {isFetching && <span className="text-[11px] text-text-muted">Обновление...</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-[6px] border border-rose-500/40 bg-rose-950/20 px-3.5 py-2.5">
            <div className="text-[11px] text-rose-300/80">Всего кейсов в пуле</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-rose-300">
              {summary.totalCount}
            </div>
          </div>
          <div className="rounded-[6px] border border-rose-500/40 bg-rose-950/20 px-3.5 py-2.5">
            <div className="text-[11px] text-rose-300/80">Сумма в рублях (RUB)</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-rose-200">
              {formatRub(summary.totalRub)}
            </div>
          </div>
          <div className="rounded-[6px] border border-rose-500/40 bg-rose-950/20 px-3.5 py-2.5">
            <div className="text-[11px] text-rose-300/80">Сумма в USDT</div>
            <div className="mt-0.5 text-[20px] font-semibold tabular-nums text-rose-200">
              {formatUsdt(summary.totalUsdt)}
            </div>
          </div>
        </div>

        {/* Поиск и фильтры */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="h-8 px-3 rounded-[5px] border border-border bg-surface text-[12px] text-text-primary hover:bg-hover"
            onClick={() => setHistory(!history)}
          >
            {history ? 'Открытые кейсы' : 'История закрытий'}
          </button>
          <div className="relative flex-1 min-w-[220px] max-w-[340px]">
            <Search className="h-3.5 w-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск: TG, ID, ФИО, реквизит, банк, комментарий..."
              className="pl-8 h-8 text-[12px]"
            />
          </div>

          <select
            aria-label="Фильтр по сотруднику"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">Все сотрудники</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.displayName}
              </option>
            ))}
          </select>

          <select
            aria-label="Фильтр по площадке"
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
            className="h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">Все площадки</option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 text-[12px] text-text-muted">
            <span>с</span>
            <Input
              aria-label="Дата с"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 w-[135px] text-[12px]"
            />
            <span>по</span>
            <Input
              aria-label="Дата по"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 w-[135px] text-[12px]"
            />
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-secondary hover:bg-hover hover:text-text-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Таблица потеряшек */}
      <div className="flex-1 overflow-auto">
        {history ? (
          <div className="p-4 space-y-2">
            {isHistoryLoading ? (
              <div className="text-[13px] text-text-muted">Загрузка истории...</div>
            ) : closures.length === 0 ? (
              <EmptyState title="Закрытых потеряшек пока нет" />
            ) : (
              closures.map((c) => (
                <div
                  key={c.id}
                  className="rounded-[6px] border border-border bg-surface px-3.5 py-2.5 text-[12px] flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="font-medium text-text-primary tabular-nums">
                      Заявка #{c.orderNumber}
                      {c.platformOrderId ? (
                        <span className="ml-2 font-mono text-[11px] text-accent">
                          ID ордера: {c.platformOrderId}
                        </span>
                      ) : null}
                      {' · '}
                      <span className="text-emerald-400">
                        {formatRub(c.rubAmount)} ({formatUsdt(c.usdtAmount)})
                      </span>
                    </div>
                    {c.closingComment && (
                      <div className="text-[11.5px] text-text-secondary">
                        Комментарий: {c.closingComment}
                      </div>
                    )}
                  </div>
                  <div className="text-[11px] text-text-muted tabular-nums">
                    Закрыл: <span className="text-text-primary">{c.closedByName}</span> ·{' '}
                    {new Date(c.closedAt).toLocaleString('ru-RU')}
                  </div>
                </div>
              ))
            )}
            {(closurePage?.totalPages ?? 1) > 1 && (
              <div className="flex items-center justify-between pt-3 text-[12px] text-text-secondary">
                <span>
                  Страница {closurePage?.page} из {closurePage?.totalPages} · всего{' '}
                  {closurePage?.total}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => p - 1)}
                    className="rounded border border-border px-3 py-1.5 disabled:opacity-40"
                  >
                    Назад
                  </button>
                  <button
                    type="button"
                    disabled={historyPage >= (closurePage?.totalPages ?? 1)}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="rounded border border-border px-3 py-1.5 disabled:opacity-40"
                  >
                    Далее
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : isLoading ? (
          <div className="p-8 text-center text-[13px] text-text-muted">
            Загрузка списка потеряшек...
          </div>
        ) : isError ? (
          <div className="p-8 max-w-md mx-auto text-center space-y-3">
            <div className="rounded-[6px] border border-danger/40 bg-danger/10 p-4 text-[13px] text-danger">
              Не удалось загрузить список потеряшек:{' '}
              {error instanceof Error ? error.message : 'Ошибка сети или сервера'}
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex items-center gap-1.5 rounded-[5px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-text-primary hover:bg-hover"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Повторить
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="Потеряшек не найдено"
              description={
                hasFilters
                  ? 'Попробуйте изменить или сбросить параметры фильтрации.'
                  : 'Сейчас нет открытых кейсов в пуле потеряшек.'
              }
            />
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-[12px]">
            <thead className="sticky top-0 z-10 bg-surface border-b border-border text-[11px] uppercase tracking-wider text-text-muted">
              <tr>
                <th className="py-2.5 px-3 font-medium">Сотрудник / Заявка</th>
                <th className="py-2.5 px-3 font-medium">Клиент (TG / Получатель)</th>
                <th className="py-2.5 px-3 font-medium">Реквизит и банк</th>
                <th className="py-2.5 px-3 font-medium">Площадка / ID ордера</th>
                <th className="py-2.5 px-3 font-medium text-right">Сумма</th>
                <th className="py-2.5 px-3 font-medium">Комментарий</th>
                <th className="py-2.5 px-3 font-medium text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => {
                const dt = new Date(item.createdAt);
                const dateFormatted = dt.toLocaleString('ru-RU', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const isEditing = editingCaseId === item.id;

                return (
                  <tr
                    key={item.id}
                    onClick={() => {
                      if (!isEditing) openCaseCard(item);
                    }}
                    className={cn(
                      'transition-colors border-l-2 border-l-rose-500 bg-rose-950/15 hover:bg-rose-950/25',
                      !isEditing && 'cursor-pointer',
                    )}
                  >
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-medium text-text-primary">{item.employeeName}</div>
                      <div className="text-[11px] text-text-muted tabular-nums">
                        №{item.dailyNumber} (#{item.orderNumber}) ·{' '}
                        {SHIFT_LABELS[item.shiftPeriod] ?? item.shiftPeriod} · {dateFormatted}
                      </div>
                      {item.externalId && (
                        <div className="text-[10.5px] font-mono text-text-secondary">
                          Биржа: {item.externalId}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 align-top">
                      <div className="font-medium text-text-primary">
                        {item.fullName || '—'}
                      </div>
                      <div className="text-[11px] text-text-secondary">
                        {item.telegram || '—'}
                        {item.telegramId && (
                          <span className="ml-1.5 font-mono text-text-muted">
                            ({item.telegramId})
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 align-top">
                      <div className="font-mono text-[11.5px] text-text-primary">
                        {item.requisite || item.phone || '—'}
                      </div>
                      <div className="text-[11px] text-text-muted">{item.bankName || '—'}</div>
                    </td>

                    <td
                      className="py-2.5 px-3 align-top"
                      onClick={(e) => {
                        if (isEditing) e.stopPropagation();
                      }}
                    >
                      <div className="text-text-primary font-medium">
                        {item.merchantName || '—'}
                      </div>
                      {isEditing ? (
                        <Input
                          value={editPlatformOrderId}
                          onChange={(e) => setEditPlatformOrderId(e.target.value)}
                          placeholder="ID ордера..."
                          className="mt-1 h-[26px] w-[150px] text-[11px] font-mono"
                        />
                      ) : (
                        <div className="text-[11px] font-mono text-accent">
                          {item.platformOrderId ? `ID: ${item.platformOrderId}` : 'ID не указан'}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right align-top tabular-nums">
                      <div className="font-semibold text-rose-200">
                        {formatRub(item.rubAmount)}
                      </div>
                      <div className="text-[11px] text-rose-300/80">
                        {formatUsdt(item.usdtAmount)}
                      </div>
                    </td>

                    <td
                      className="py-2.5 px-3 align-top max-w-[260px]"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      {isEditing ? (
                        <div className="space-y-1.5">
                          <textarea
                            value={editComment}
                            onChange={(e) => setEditComment(e.target.value)}
                            placeholder="Например: Ждём пруф от 7X"
                            rows={2}
                            className="w-full rounded border border-accent bg-bg px-2 py-1 text-[11.5px] text-text-primary focus:outline-none"
                          />
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={updateCaseMut.isPending}
                              onClick={() =>
                                updateCaseMut.mutate({
                                  paymentId: item.id,
                                  platformOrderId: editPlatformOrderId.trim() || null,
                                  comment: editComment.trim() || null,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-accent px-2 py-0.5 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              Сохранить
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCaseId(null)}
                              className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-text-muted hover:text-text-primary"
                            >
                              <X className="h-3 w-3" />
                              Отмена
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              'text-[12px] break-words',
                              item.comment ? 'text-text-primary' : 'text-text-muted',
                            )}
                          >
                            {item.comment || 'Нет комментария'}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditCase(item)}
                            title="Редактировать комментарий и ID ордера"
                            className="shrink-0 rounded p-1 text-text-muted hover:bg-hover hover:text-text-primary"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>

                    <td
                      className="py-2.5 px-3 text-right align-top whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={closeMut.isPending}
                        onClick={() => {
                          setClosingItem(item);
                          setClosingComment('');
                        }}
                        className="rounded-[5px] bg-emerald-600 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition-colors"
                      >
                        Успех
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Карточка кейса потеряшки */}
      {selectedCase && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/55"
          onClick={() => setSelectedCase(null)}
        >
          <div
            className="w-full max-w-[460px] h-full bg-surface border-l border-border shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-[4px] border border-rose-500/60 bg-rose-600/30 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                    Потеряшка
                  </span>
                  <span className="text-[14px] font-semibold text-text-primary tabular-nums">
                    Заявка №{selectedCase.dailyNumber}
                  </span>
                  <span className="text-[11px] text-text-muted tabular-nums">
                    (#{selectedCase.orderNumber})
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-text-muted">
                  {selectedCase.employeeName} · Смена:{' '}
                  {SHIFT_LABELS[selectedCase.shiftPeriod] ?? selectedCase.shiftPeriod} ·{' '}
                  {new Date(selectedCase.createdAt).toLocaleString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCase(null)}
                className="rounded p-1 text-text-muted hover:bg-hover hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Сумма и площадка */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[8px] border border-rose-500/40 bg-rose-950/20 p-3 tabular-nums">
                  <div className="text-[11px] text-rose-300/80">Сумма платежа</div>
                  <div className="mt-0.5 text-[17px] font-semibold text-rose-200">
                    {formatRub(selectedCase.rubAmount)}
                  </div>
                  <div className="text-[12px] text-rose-300/90">
                    {formatUsdt(selectedCase.usdtAmount)}
                  </div>
                </div>
                <div className="rounded-[8px] border border-border bg-bg p-3">
                  <div className="text-[11px] text-text-muted">Площадка</div>
                  <div className="mt-0.5 text-[14px] font-semibold text-text-primary">
                    {selectedCase.merchantName || 'Не указана'}
                  </div>
                  <div className="text-[11px] text-text-muted tabular-nums">
                    Курс заявки: {selectedCase.rate}
                  </div>
                </div>
              </div>

              {/* Данные клиента и реквизитов из заявки */}
              <div className="rounded-[8px] border border-border bg-bg p-3.5 space-y-2.5 text-[12px]">
                <div className="text-[10.5px] uppercase tracking-wider text-text-muted">
                  Данные клиента и реквизитов
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                  <div>
                    <div className="text-[11px] text-text-muted">Telegram</div>
                    <div className="font-medium text-text-primary break-all">
                      {selectedCase.telegram || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-text-muted">TG ID</div>
                    <div className="font-mono text-text-primary break-all">
                      {selectedCase.telegramId || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-text-muted">Получатель (ФИО)</div>
                    <div className="font-medium text-text-primary">
                      {selectedCase.fullName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-text-muted">Банк</div>
                    <div className="text-text-primary">{selectedCase.bankName || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-text-muted">Реквизит / Телефон</div>
                    <div className="font-mono text-text-primary break-all">
                      {selectedCase.requisite || selectedCase.phone || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-text-muted">ID заявки (с биржи)</div>
                    <div className="font-mono text-text-primary break-all">
                      {selectedCase.externalId || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Поля кейса потеряшки */}
              <div className="rounded-[8px] border border-border bg-bg p-3.5 space-y-3">
                <div className="text-[10.5px] uppercase tracking-wider text-text-muted">
                  Детали кейса
                </div>
                <div>
                  <label className="block text-[11px] text-text-muted mb-1">
                    ID ордера
                  </label>
                  <Input
                    value={cardPlatformOrderId}
                    onChange={(e) => setCardPlatformOrderId(e.target.value)}
                    placeholder="Введите ID ордера..."
                    className="h-[32px] text-[12px] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-text-muted mb-1">
                    Комментарий
                  </label>
                  <textarea
                    value={cardComment}
                    onChange={(e) => setCardComment(e.target.value)}
                    placeholder="Например: Ждём пруф от 7X"
                    rows={3}
                    className="w-full resize-y rounded-[7px] border border-border bg-surface px-2.5 py-2 text-[12px] text-text-primary focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={updateCaseMut.isPending}
                    onClick={() =>
                      updateCaseMut.mutate({
                        paymentId: selectedCase.id,
                        platformOrderId: cardPlatformOrderId.trim() || null,
                        comment: cardComment.trim() || null,
                      })
                    }
                  >
                    Сохранить изменения
                  </Button>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-border flex items-center justify-between gap-2">
              {(isManager || selectedCase.employeeId === myId) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleOpenOrder(selectedCase.sheetOrderId)}
                >
                  Перейти к заявке →
                </Button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSelectedCase(null)}
                >
                  Закрыть
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const item = selectedCase;
                    setSelectedCase(null);
                    setClosingItem(item);
                    setClosingComment('');
                  }}
                >
                  Успех
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Модалка закрытия кейса с итоговым комментарием */}
      {closingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setClosingItem(null)}
        >
          <div
            className="w-full max-w-[420px] rounded-[10px] border border-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 className="text-[14px] font-semibold text-text-primary">
                Закрыть кейс потеряшки · №{closingItem.dailyNumber}
              </h3>
              <button
                type="button"
                onClick={() => setClosingItem(null)}
                className="rounded p-1 text-text-muted hover:bg-hover hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="rounded-[7px] border border-border bg-bg px-3 py-2 text-[12px] space-y-1">
                <div className="text-text-primary font-medium">
                  {closingItem.merchantName || 'Площадка не указана'} ·{' '}
                  <span className="tabular-nums text-emerald-400">
                    {formatRub(closingItem.rubAmount)} ({formatUsdt(closingItem.usdtAmount)})
                  </span>
                </div>
                {closingItem.platformOrderId && (
                  <div className="text-[11px] font-mono text-text-secondary">
                    ID ордера: {closingItem.platformOrderId}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[11px] text-text-muted mb-1">
                  Итоговый комментарий закрытия
                </label>
                <textarea
                  value={closingComment}
                  onChange={(e) => setClosingComment(e.target.value)}
                  placeholder="Например: Пруф получен от 7X, платёж зачислен"
                  rows={2}
                  className="w-full resize-y rounded-[7px] border border-border bg-bg px-2.5 py-2 text-[12px] text-text-primary focus:border-accent focus:outline-none"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setClosingItem(null)}
                disabled={closeMut.isPending}
              >
                Отмена
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={closeMut.isPending}
                onClick={() =>
                  closeMut.mutate({
                    id: closingItem.id,
                    comment: closingComment.trim() || null,
                  })
                }
              >
                Подтвердить успех
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
