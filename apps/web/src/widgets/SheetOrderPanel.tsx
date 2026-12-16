import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Phone, Plus, Trash2, X } from '../shared/ui/icons';
import {
  OrderAccountConfigDto,
  OrderBankConfigDto,
  OrderMerchantConfigDto,
  OrderSourceConfigDto,
  OrderStatusConfigDto,
  SHEET_SHIFT_PERIOD_LABELS,
  SheetOrderDto,
  SheetOrderPhoneDto,
  SheetPaymentStatus,
  formatDateTime,
  formatRub,
  formatUsdt,
  resolveMerchantCoefficientForShift,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { getDictBadgeClass, getDictOptionColor } from '../shared/lib/colors';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, CopyButton, Input, cn } from '../shared/ui/primitives';
import { LostCaseModal, LostCasePreviewInfo } from './LostCaseModal';

interface SheetOrderPanelProps {
  order: SheetOrderDto;
  initialTab?: 'info' | 'payments';
  readOnly?: boolean;
  statuses: OrderStatusConfigDto[];
  sources: OrderSourceConfigDto[];
  accounts: OrderAccountConfigDto[];
  banks: OrderBankConfigDto[];
  merchants: OrderMerchantConfigDto[];
  onClose: () => void;
  onOrderUpdated: (updated: SheetOrderDto) => void;
  onOrderDeleted: (id: string) => void;
}

function PhoneBlock({
  item,
  index,
  orderId,
  banks,
  onChanged,
}: {
  item: SheetOrderPhoneDto;
  index: number;
  orderId: string;
  banks: OrderBankConfigDto[];
  onChanged: (order: SheetOrderDto) => void;
}) {
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const [phone, setPhone] = useState(item.phone);
  const [phoneFullName, setPhoneFullName] = useState(item.fullName ?? '');
  const [bankId, setBankId] = useState(item.bankId ?? '');
  const [customBank, setCustomBank] = useState(item.bankName ?? '');

  useEffect(() => {
    setPhone(item.phone);
    setPhoneFullName(item.fullName ?? '');
    setBankId(item.bankId ?? '');
    setCustomBank(item.bankName ?? '');
  }, [item]);

  const selectedBank = banks.find((b) => b.id === bankId);
  const isOtherBank = selectedBank?.name === 'Другое' || selectedBank?.name === 'Другой';

  const savePhoneMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.patch<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/phones/${item.id}`, payload),
    onSuccess: (res) => {
      onChanged(res.order);
    },
    onError: (err) => {
      pushToast({
        title: 'Ошибка сохранения номера',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const deletePhoneMut = useMutation({
    mutationFn: () =>
      api.delete<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/phones/${item.id}`),
    onSuccess: (res) => {
      onChanged(res.order);
      pushToast({ title: 'Номер удалён', variant: 'default' });
    },
  });

  return (
    <div className="rounded-lg border border-border bg-bg p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-text-secondary flex items-center gap-1">
          <Phone className="w-3 h-3 text-accent" />
          Реквизит {index + 1}
        </span>
        <button
          type="button"
          onClick={() => deletePhoneMut.mutate()}
          className="p-1 text-text-muted hover:text-danger"
          title="Удалить реквизит"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          onBlur={() => {
            const val = phone.trim();
            if (val && val !== item.phone) savePhoneMut.mutate({ phone: val });
          }}
          placeholder="+7 ..."
          className="h-[30px] text-[12px]"
        />
        <select
          value={bankId}
          onChange={(e) => {
            const nextId = e.target.value || null;
            setBankId(nextId ?? '');
            const b = banks.find((x) => x.id === nextId);
            savePhoneMut.mutate({
              bankId: nextId,
              bankName: b?.name === 'Другое' || b?.name === 'Другой' ? (customBank || b.name) : b?.name ?? null,
            });
          }}
          className="h-[30px] w-full rounded-md border border-border bg-surface px-2 text-[12px] text-text-primary"
        >
          <option value="">Банк...</option>
          {banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {isOtherBank && (
        <Input
          value={customBank}
          onChange={(e) => setCustomBank(e.target.value)}
          onBlur={() => {
            const val = customBank.trim();
            if (val !== (item.bankName ?? '')) {
              savePhoneMut.mutate({ bankId: bankId || null, bankName: val || 'Другое' });
            }
          }}
          placeholder="Введите название банка..."
          className="h-[30px] text-[12px]"
        />
      )}

      <div>
        <label className="mb-1 block text-[11px] text-text-muted">ФИО</label>
        <Input aria-label="ФИО"
          value={phoneFullName}
          onChange={(e) => setPhoneFullName(e.target.value)}
          onBlur={() => {
            const val = phoneFullName.trim() || null;
            if (val !== (item.fullName ?? null)) savePhoneMut.mutate({ fullName: val });
          }}
          placeholder="Введите ФИО получателя"
          className="h-[30px] text-[12px]"
        />
      </div>
    </div>
  );
}

export function SheetOrderPanel({
  order,
  initialTab = 'info',
  readOnly = false,
  statuses,
  sources,
  accounts,
  banks,
  merchants,
  onClose,
  onOrderUpdated,
  onOrderDeleted,
}: SheetOrderPanelProps) {
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const released = (order.statusWorkflowName ?? order.statusName)?.trim().toLowerCase() === 'релиз';
  const isLead = useWorkspaceStore((s) => s.employeeRole === 'TEAM_LEAD');
  const [panelTab, setPanelTab] = useState<'info' | 'payments'>(initialTab);
  useEffect(() => {
    setPanelTab(initialTab);
  }, [initialTab]);
  const [externalId, setExternalId] = useState(order.externalId ?? '');
  const [fullName, setFullName] = useState(order.fullName ?? '');
  const [defaultPhone, setDefaultPhone] = useState(order.phone ?? '');
  const [defaultBankId, setDefaultBankId] = useState(order.bankId ?? banks[0]?.id ?? '');
  const [telegram, setTelegram] = useState(order.telegram ?? '');
  const [telegramId, setTelegramId] = useState(order.telegramId ?? '');
  const [rate, setRate] = useState(Number(order.rate) > 0 ? order.rate : '');
  const [rubAmount, setRubAmount] = useState(order.rubAmount);
  const [comment, setComment] = useState(order.comment ?? '');

  // Добавление нового номера
  const [addingPhone, setAddingPhone] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newPhoneFullName, setNewPhoneFullName] = useState('');
  const [newPhoneBankId, setNewPhoneBankId] = useState(banks[0]?.id ?? '');
  const [newPhoneCustomBank, setNewPhoneCustomBank] = useState('');
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverComment, setHandoverComment] = useState('');

  const handoverMut = useMutation({
    mutationFn: () =>
      api.post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/handover`, {
        comment: handoverComment.trim() || null,
      }),
    onSuccess: (res) => {
      setHandoverOpen(false);
      setHandoverComment('');
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['handovers'] });
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      onOrderUpdated(res.order);
      pushToast({ title: 'Заявка отправлена в «Передачки»', variant: 'success' });
    },
    onError: (err: unknown) => {
      pushToast({
        title: 'Не удалось оформить передачу',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  // Добавление платежа (по логике 2 Отдел Вход: Рубли + Доллары + Площадка с коэффициентом)
  const [payRub, setPayRub] = useState('');
  const [payUsdt, setPayUsdt] = useState('');
  const [payStatus, setPayStatus] = useState<SheetPaymentStatus>(SheetPaymentStatus.PAID);
  const [payMerchantId, setPayMerchantId] = useState('');
  const [payPhoneId, setPayPhoneId] = useState(order.phones[0]?.id ?? '');
  const [payComment, setPayComment] = useState('');
  const [lostDraft, setLostDraft] = useState<{
    mode: 'existing' | 'new';
    paymentId?: string;
    preview: LostCasePreviewInfo;
  } | null>(null);

  // Синхронизация при редактировании строки в основной таблице
  useEffect(() => {
    setExternalId(order.externalId ?? '');
    setFullName(order.fullName ?? '');
    setDefaultPhone(order.phone ?? '');
    setDefaultBankId(order.bankId ?? banks[0]?.id ?? '');
    setTelegram(order.telegram ?? '');
    setTelegramId(order.telegramId ?? '');
    setRate(Number(order.rate) > 0 ? order.rate : '');
    setRubAmount(order.rubAmount);
    setComment(order.comment ?? '');
    if (order.phones.length > 0 && !order.phones.some((p) => p.id === payPhoneId)) {
      setPayPhoneId(order.phones[0]!.id);
    }
  }, [order, payPhoneId]);

  const syncAfterChange = (updated: SheetOrderDto) => {
    onOrderUpdated(updated);
    void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
  };

  const updateOrderMut = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      api.patch<{ order: SheetOrderDto; warning?: string | null }>(`/sheet-orders/${order.id}`, patch),
    onSuccess: (res) => {
      syncAfterChange(res.order);
      if (res.warning) {
        pushToast({ title: 'Внимание', description: res.warning, variant: 'default' });
      }
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка обновления',
        description: err instanceof ApiError ? err.message : 'Не удалось обновить заявку',
        variant: 'danger',
      });
    },
  });

  const addPhoneMut = useMutation({
    mutationFn: () => {
      const b = banks.find((x) => x.id === newPhoneBankId);
      return api.post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/phones`, {
        phone: newPhone.trim(),
        fullName: newPhoneFullName.trim() || null,
        bankId: newPhoneBankId || null,
        bankName: b?.name === 'Другое' ? (newPhoneCustomBank.trim() || 'Другое') : b?.name ?? null,
      });
    },
    onSuccess: (res) => {
      syncAfterChange(res.order);
      setNewPhone('');
      setNewPhoneFullName('');
      setNewPhoneCustomBank('');
      setAddingPhone(false);
      pushToast({ title: 'Номер добавлен', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Ошибка добавления номера',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const addPaymentMut = useMutation({
    mutationFn: () => {
      const selectedPhone = order.phones.find((p) => p.id === payPhoneId);
      const cleanUsdt = payUsdt.replace(',', '.').trim();
      return api.post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/payments`, {
        rubAmount: payRub.replace(',', '.').trim(),
        usdtAmount: cleanUsdt,
        status: payStatus,
        merchantId: payMerchantId,
        bankId: selectedPhone?.bankId ?? order.bankId ?? null,
        bankName: selectedPhone?.bankName ?? order.bankName ?? null,
        requisite: selectedPhone ? (selectedPhone.requisite || selectedPhone.phone) : null,
        comment: payComment.trim() || null,
      });
    },
    onSuccess: (res) => {
      syncAfterChange(res.order);
      setPayMerchantId('');
      setPayRub('');
      setPayUsdt('');
      setPayStatus(SheetPaymentStatus.PAID);
      setPayComment('');
      pushToast({ title: 'Платёж добавлен', variant: 'success' });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка платежа',
        description: err instanceof ApiError ? err.message : 'Проверьте сумму и курс',
        variant: 'danger',
      });
    },
  });

  const updatePaymentMut = useMutation({
    mutationFn: ({ paymentId, patch }: { paymentId: string; patch: Record<string, unknown> }) =>
      api.patch<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/payments/${paymentId}`, patch),
    onSuccess: (res) => {
      syncAfterChange(res.order);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CANCELLED') return;
      pushToast({
        title: 'Ошибка изменения платежа',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const deletePaymentMut = useMutation({
    mutationFn: (paymentId: string) =>
      api.delete<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/payments/${paymentId}`),
    onSuccess: (res) => {
      syncAfterChange(res.order);
      pushToast({ title: 'Платёж удалён', variant: 'default' });
    },
  });

  const deleteOrderMut = useMutation({
    mutationFn: () => api.delete(`/sheet-orders/${order.id}`),
    onSuccess: () => {
      onOrderDeleted(order.id);
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: `Заявка №${order.dailyNumber} удалена`, variant: 'default' });
    },
  });

  const handoverLabels: Record<string, string> = {
    CLAIMED: order.handoverFromEmployeeName ? `Принята от ${order.handoverFromEmployeeName}` : 'Принята',
    TRANSFERRED: order.handoverTargetEmployeeName ? `Передана сотруднику · ${order.handoverTargetEmployeeName}` : 'Передана',
    ASSIGNED: `Назначена · ${order.handoverTargetEmployeeName ?? 'сотруднику'}`,
    OPEN: 'Ожидает получения',
  };
  const handoverLabel = handoverLabels[order.handoverState ?? ''];

  const newPhoneBankObj = banks.find((b) => b.id === newPhoneBankId);
  const selectedMerchant = merchants.find((m) => m.id === payMerchantId);
  const previewCoef = selectedMerchant
    ? Number(resolveMerchantCoefficientForShift(selectedMerchant, order.shiftPeriod))
    : null;
  const previewUsdtInput = Number(payUsdt.replace(',', '.').trim()) || 0;
  const previewEffectiveUsdt = previewCoef !== null ? previewUsdtInput * previewCoef : null;

  return (
    <div className="workspace-panel-enter w-[460px] max-w-full border-l border-border bg-surface flex flex-col absolute right-0 top-0 bottom-0 z-30 shadow-[-12px_0_32px_rgba(0,0,0,0.45)]">
      <header className="order-panel-header border-b border-border bg-elevated">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[16px] font-extrabold text-text-primary">Заявка №{order.dailyNumber}</h2>
          {order.internalId && (
            <span className="order-internal-id">
              <CopyButton value={order.internalId} label={order.internalId} title="Скопировать внутренний ID" />
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="order-panel-close rounded-md text-text-muted hover:text-text-primary hover:bg-hover"
          aria-label="Закрыть панель"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="order-panel-details">
          <span className="truncate font-semibold text-text-secondary" title={order.employeeName}>{order.employeeName}</span>
          <span className="shrink-0">Обновлено {formatDateTime(order.updatedAt)}</span>
        </div>
        {order.externalId && (
          <div className="order-panel-external">
            <span className="shrink-0">ID с биржи</span>
            <span className="truncate text-text-secondary" title={order.externalId}>{order.externalId}</span>
            <CopyButton value={order.externalId} />
          </div>
        )}
        {handoverLabel && (
          <div className={cn('order-panel-transfer', order.handoverState === 'TRANSFERRED'
            ? 'text-warning' : order.handoverState === 'CLAIMED' ? 'text-info' : 'text-accent')}>
            <ArrowRightLeft className="h-3 w-3 shrink-0" />
            <span>{handoverLabel}{order.handoverState === 'TRANSFERRED' && ' · Только просмотр'}</span>
          </div>
        )}
      </header>

      {/* Вкладки панели как на референсе */}
      <div className="px-4 pt-3 border-b border-border flex items-center gap-4 bg-surface">
        <button
          type="button"
          onClick={() => setPanelTab('info')}
          className={cn(
            'pb-3 text-[13px] font-bold border-b-2 transition-colors',
            panelTab === 'info'
              ? 'border-accent text-text-primary'
              : 'border-transparent text-text-muted hover:text-text-primary',
          )}
        >
          Основная информация
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('payments')}
          className={cn(
            'pb-3 text-[13px] font-bold border-b-2 transition-colors',
            panelTab === 'payments'
              ? 'border-accent text-text-primary'
              : 'border-transparent text-text-muted hover:text-text-primary',
          )}
        >
          Платежи ({order.payments.length})
        </button>
      </div>

      {(order.comment || order.handoverComment) && (
        <div className="space-y-1.5 border-b border-border bg-bg/70 px-4 py-2.5">
          {order.comment && (
            <div className="rounded-md border border-border bg-elevated/60 px-2.5 py-2">
              <div className="mb-0.5 text-[10px] font-semibold text-text-muted">Комментарий к заявке</div>
              <p className="max-h-[96px] overflow-y-auto whitespace-pre-wrap break-words text-[12px] leading-5 text-text-primary">{order.comment}</p>
            </div>
          )}
          {order.handoverComment && (
            <div className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-2">
              <div className="mb-0.5 text-[10px] font-semibold text-accent">Комментарий при передаче</div>
              <p className="max-h-[96px] overflow-y-auto whitespace-pre-wrap break-words text-[12px] leading-5 text-text-primary">{order.handoverComment}</p>
            </div>
          )}
        </div>
      )}

      {released && !readOnly && (
        <p className="shrink-0 border-b border-border px-4 py-2 text-xs text-text-secondary">
          Для исправления суммы, курса или чеков выберите «Нерелиз» в основной информации.
        </p>
      )}
      <fieldset disabled={readOnly} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
        {panelTab === 'info' && (
          <>
        {/* Финансовая сводка */}
        <div className="grid grid-cols-2 gap-2.5 bg-elevated/60 border border-border rounded-lg p-3">
          <div>
            <div className="text-[11px] text-text-muted">Сумма заявки</div>
            <div className="text-[14px] font-semibold tabular-nums">{formatRub(order.rubAmount)}</div>
            <div className="text-[11px] text-text-muted tabular-nums">{formatUsdt(order.usdtAmount)}</div>
          </div>
          <div>
            <div className="text-[11px] text-text-muted">Оплачено</div>
            <div className="text-[13px] font-medium tabular-nums text-success">
              {formatRub(order.paidRub)}
            </div>
            <div
              className={cn(
                'text-[12px] font-semibold tabular-nums',
                Number(order.remainingRub) !== 0 ? 'text-warning' : 'text-text-muted',
              )}
            >
              {Number(order.remainingRub) < 0 ? 'Перелив' : 'Остаток'} {formatRub(Math.abs(Number(order.remainingRub)))}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-text-muted">Прибыль заявки ($)</div>
            <div className="text-[13px] font-semibold tabular-nums text-accent">
              {formatUsdt(order.profitUsdt)}
            </div>
            <div className="text-[11px] text-text-muted tabular-nums">{formatRub(order.profitRub)}</div>
          </div>
          <div>
            <div className="text-[11px] text-text-muted">Личная прибыль ({order.sourceName || 'источник'})</div>
            <div className="text-[13px] font-semibold tabular-nums text-success">
              {formatUsdt(order.personalProfitUsdt)}
            </div>
          </div>
        </div>

        {/* Основные реквизиты заявки */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-text-muted mb-1">ID заявки (с биржи)</label>
              <Input aria-label="ID заявки (с биржи)"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                onBlur={() => {
                  const val = externalId.trim() || null;
                  if (val !== order.externalId) updateOrderMut.mutate({ externalId: val });
                }}
                placeholder="ID с биржи"
                className="h-[30px] text-[12px]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Аккаунт</label>
              <select aria-label="Аккаунт"
                value={order.accountId ?? ''}
                onChange={(e) => updateOrderMut.mutate({ accountId: e.target.value || null })}
                className="h-[30px] w-full rounded-md border border-border bg-bg px-2 text-[12px] text-text-primary"
              >
                <option value="">— Выберите —</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Источник</label>
              <select aria-label="Источник"
                value={order.sourceId ?? ''}
                onChange={(e) => updateOrderMut.mutate({ sourceId: e.target.value || null })}
                className="h-[30px] w-full rounded-md border border-border bg-bg px-2 text-[12px] text-text-primary"
              >
                <option value="">—</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Статус</label>
              <select aria-label="Статус" disabled={updateOrderMut.isPending || order.handoverState === 'TRANSFERRED'}
                value={order.statusId ?? ''}
                onChange={(e) => updateOrderMut.mutate({ statusId: e.target.value || null })}
                className={cn(
                  'h-[30px] w-full rounded-md border px-2 text-[12px] font-medium',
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
              {!readOnly && !released && Number(order.remainingRub) < -1000 && (
                <p className="mt-1 text-[11px] leading-4 text-warning">{isLead ? 'Проверьте перелив и выберите «Релиз» для подтверждения.' : 'Для релиза передайте тимлиду VH-ID из шапки заявки.'}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Telegram</label>
              <Input aria-label="Telegram"
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                onBlur={() => {
                  const val = telegram.trim() || null;
                  if (val !== order.telegram) updateOrderMut.mutate({ telegram: val });
                }}
                placeholder="@username"
                className="h-[30px] text-[12px]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Телеграм ID</label>
              <Input aria-label="Телеграм ID"
                value={telegramId}
                onChange={(e) => setTelegramId(e.target.value)}
                onBlur={() => {
                  const val = telegramId.trim() || null;
                  if (val !== order.telegramId) updateOrderMut.mutate({ telegramId: val });
                }}
                placeholder="1873745353"
                className="h-[30px] text-[12px] tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Курс</label>
              <Input aria-label="Курс" disabled={released}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                onBlur={() => {
                  const val = rate.replace(',', '.').trim();
                  if (val && val !== order.rate) updateOrderMut.mutate({ rate: val }, { onError: () => setRate(order.rate) });
                }}
                placeholder="Курс"
                className="h-[30px] text-[12px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-text-muted mb-1">Сумма заявки (RUB)</label>
              <Input aria-label="Сумма заявки (RUB)" disabled={released}
                value={rubAmount}
                onChange={(e) => setRubAmount(e.target.value)}
                onBlur={() => {
                  const val = rubAmount.replace(',', '.').trim();
                  if (val && val !== order.rubAmount) updateOrderMut.mutate({ rubAmount: val }, { onError: () => setRubAmount(order.rubAmount) });
                }}
                className="h-[30px] text-[12px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-text-muted mb-1">Комментарий</label>
            <textarea aria-label="Комментарий"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onBlur={() => {
                const val = comment.trim() || null;
                if (val !== order.comment) updateOrderMut.mutate({ comment: val });
              }}
              placeholder="Заметка по заявке..."
              rows={3}
              className="w-full resize-y rounded-md border border-border bg-bg px-2.5 py-2 text-[12px] leading-5 text-text-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Реквизиты */}
        <div className="space-y-2.5 pt-3 border-t border-border">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-text-primary">
              Реквизиты ({order.phones.length > 0 ? order.phones.length : 1})
            </h3>
            <Button size="sm" variant="secondary" onClick={() => setAddingPhone((v) => !v)}>
              <Plus className="w-3.5 h-3.5" />
              Добавить реквизит
            </Button>
          </div>

          {order.phones.length === 0 ? (
            <div className="rounded-lg border border-border bg-bg p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-text-secondary flex items-center gap-1">
                  <Phone className="w-3 h-3 text-accent" />
                  Реквизит 1
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={defaultPhone}
                  onChange={(e) => setDefaultPhone(e.target.value)}
                  onBlur={() => {
                    const val = defaultPhone.trim();
                    if (!val) return;
                    const b = banks.find((x) => x.id === defaultBankId);
                    void api
                      .post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/phones`, {
                        phone: val,
                        fullName: fullName.trim() || null,
                        bankId: defaultBankId || null,
                        bankName: b?.name ?? null,
                      })
                      .then((res) => syncAfterChange(res.order));
                  }}
                  placeholder="+7 ..."
                  className="h-[30px] text-[12px]"
                />
                <select
                  value={defaultBankId}
                  onChange={(e) => {
                    const nextId = e.target.value || null;
                    setDefaultBankId(nextId ?? '');
                    const b = banks.find((x) => x.id === nextId);
                    if (defaultPhone.trim()) {
                      void api
                        .post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/phones`, {
                          phone: defaultPhone.trim(),
                          fullName: fullName.trim() || null,
                          bankId: nextId,
                          bankName: b?.name ?? null,
                        })
                        .then((res) => syncAfterChange(res.order));
                    } else {
                      updateOrderMut.mutate({ bankId: nextId, bankName: b?.name ?? null });
                    }
                  }}
                  className="h-[30px] w-full rounded-md border border-border bg-surface px-2 text-[12px] text-text-primary"
                >
                  <option value="">Банк...</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-text-muted">ФИО</label>
                <Input aria-label="ФИО"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={() => {
                    const val = fullName.trim() || null;
                    if (defaultPhone.trim() && val) {
                      const b = banks.find((x) => x.id === defaultBankId);
                      void api
                        .post<{ order: SheetOrderDto }>(`/sheet-orders/${order.id}/phones`, {
                          phone: defaultPhone.trim(),
                          fullName: val,
                          bankId: defaultBankId || null,
                          bankName: b?.name ?? null,
                        })
                        .then((res) => syncAfterChange(res.order));
                    } else if (val !== order.fullName) {
                      updateOrderMut.mutate({ fullName: val });
                    }
                  }}
                  placeholder="Введите ФИО получателя"
                  className="h-[30px] text-[12px]"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {order.phones.map((ph, idx) => (
                <PhoneBlock
                  key={ph.id}
                  item={ph}
                  index={idx}
                  orderId={order.id}
                  banks={banks}
                  onChanged={syncAfterChange}
                />
              ))}
            </div>
          )}

          {addingPhone && (
            <div className="rounded-lg border border-accent/40 bg-accent/5 p-3 space-y-2">
              <div className="text-[12px] font-medium text-text-primary">Новый реквизит</div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+7 ..."
                  className="h-[30px] text-[12px]"
                />
                <select
                  value={newPhoneBankId}
                  onChange={(e) => setNewPhoneBankId(e.target.value)}
                  className="h-[30px] w-full rounded-md border border-border bg-surface px-2 text-[12px]"
                >
                  <option value="">Банк...</option>
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              {(newPhoneBankObj?.name === 'Другой' || newPhoneBankObj?.name === 'Другое') && (
                <Input
                  value={newPhoneCustomBank}
                  onChange={(e) => setNewPhoneCustomBank(e.target.value)}
                  placeholder="Введите название банка..."
                  className="h-[30px] text-[12px]"
                />
              )}
              <div>
                <label className="mb-1 block text-[11px] text-text-muted">ФИО</label>
                <Input aria-label="ФИО"
                  value={newPhoneFullName}
                  onChange={(e) => setNewPhoneFullName(e.target.value)}
                  placeholder="Введите ФИО получателя"
                  className="h-[30px] text-[12px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setAddingPhone(false)}>
                  Отмена
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!newPhone.trim() || addPhoneMut.isPending}
                  onClick={() => addPhoneMut.mutate()}
                >
                  Сохранить реквизит
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Передача заявки другому сотруднику */}
        {!released && Number(order.remainingRub) > 0 && !['OPEN', 'ASSIGNED', 'TRANSFERRED'].includes(order.handoverState ?? '') && (
          <div className="pt-2 border-t border-border space-y-2">
            {!handoverOpen ? (
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() => setHandoverOpen(true)}
              >
                Передать заявку другому сотруднику
              </Button>
            ) : (
              <div className="rounded-lg border border-accent/40 bg-accent/10 p-2.5 space-y-2">
                <div className="text-[11px] font-medium text-accent">
                  Коллега получит новую заявку на {formatRub(Math.max(0, Number(order.remainingRub)))}. Чеки и прибыль за оплаченную часть останутся у вас.
                </div>
                <textarea
                  value={handoverComment}
                  onChange={(e) => setHandoverComment(e.target.value)}
                  placeholder="Комментарий к передаче (необязательно)..."
                  rows={3}
                  className="w-full resize-y rounded-md border border-accent/40 bg-bg px-2.5 py-2 text-[12px] leading-5 text-text-primary focus:border-accent focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setHandoverOpen(false)}>
                    Отмена
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={handoverMut.isPending}
                    onClick={() => handoverMut.mutate()}
                  >
                    Подтвердить передачу
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
          </>
        )}

        {panelTab === 'payments' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-semibold text-text-primary">
              Платежи ({order.payments.length})
            </h3>
            {!released && !readOnly && Number(order.remainingRub) > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPayRub(order.remainingRub);
                }}
                className="text-[11px] text-accent hover:underline"
              >
                Подставить остаток ({formatRub(order.remainingRub)})
              </button>
            )}
          </div>

          {order.payments.length > 0 && (
            <div className="space-y-2">
              {order.payments.map((p, idx) => {
                const isLost = p.status === SheetPaymentStatus.LOST;
                const initUsdtDisplay = Number(p.usdtAmount).toFixed(4).replace(/\.?0+$/, '') || '0';
                return (
                <div
                  key={p.id}
                  className={cn(
                    'rounded-lg border p-2.5 space-y-2 transition-colors',
                    isLost
                      ? 'border-danger bg-danger/25 shadow-[inset_0_0_0_1px_rgba(244,63,94,0.3)]'
                      : p.needsMerchant
                        ? 'border-warning/70 bg-warning/10'
                        : 'border-border bg-bg',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold text-text-secondary flex items-center gap-1.5 flex-wrap">
                      <span className={isLost ? 'text-danger' : undefined}>Платёж {idx + 1}</span>
                      {isLost && (
                        <span className="px-1.5 py-0.5 rounded bg-critical text-white text-[10px] font-semibold">
                          Потеряшка
                        </span>
                      )}
                      {p.coefficient !== null ? (
                        <span className={cn('font-normal tabular-nums', isLost ? 'text-danger' : 'text-text-muted')}>
                          × {Number(p.coefficient)} = {Number(p.effectiveUsdt).toFixed(2)} $
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-warning/20 text-warning text-[10px] font-medium">
                          Нет площадки
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        value={p.status}
                        onChange={(e) => {
                          if (e.target.value === SheetPaymentStatus.LOST && !isLost) {
                            setLostDraft({
                              mode: 'existing',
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
                            });
                            return;
                          }
                          updatePaymentMut.mutate({
                            paymentId: p.id,
                            patch: { status: e.target.value },
                          });
                        }}
                        aria-label={`Статус платежа ${idx + 1}`}
                        className={cn(
                          'h-[24px] rounded-md border px-1.5 text-[11px] font-medium focus:outline-none cursor-pointer',
                          isLost
                            ? 'border-danger bg-critical text-white font-semibold'
                            : 'border-border bg-surface text-text-secondary',
                        )}
                      >
                        <option value={SheetPaymentStatus.PAID}>Проведён</option>
                        <option value={SheetPaymentStatus.LOST}>Потеряшка</option>
                      </select>
                      <button
                        type="button"
                        disabled={released} onClick={() => deletePaymentMut.mutate(p.id)}
                        className={cn('p-1 shrink-0', isLost ? 'text-danger hover:text-text-primary' : 'text-text-muted hover:text-danger')}
                        title="Удалить платёж"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="payment-fields grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="block text-[10px] text-text-muted mb-0.5">Рубли</label>
                      <input aria-label="Рубли" disabled={released}
                        defaultValue={p.rubAmount}
                        key={`rub-${p.id}-${p.rubAmount}`}
                        onBlur={(e) => {
                          const val = e.target.value.replace(',', '.').trim();
                          e.target.value = p.rubAmount;
                          if (val && val !== p.rubAmount) {
                            updatePaymentMut.mutate({ paymentId: p.id, patch: { rubAmount: val } });
                          }
                        }}
                        className="w-full h-[28px] rounded-md border border-border bg-surface px-2 text-[12px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-text-muted mb-0.5">Доллары $</label>
                      <input aria-label="Доллары $" disabled={released}
                        defaultValue={initUsdtDisplay}
                        key={`usdt-${p.id}-${p.usdtAmount}-${p.isAutoUsdt}`}
                        onBlur={(e) => {
                          const val = e.target.value.replace(',', '.').trim();
                          e.target.value = initUsdtDisplay;
                          if (val && val !== initUsdtDisplay) {
                            updatePaymentMut.mutate({ paymentId: p.id, patch: { usdtAmount: val, isAutoUsdt: false } });
                          }
                        }}
                        className="w-full h-[28px] rounded-md border border-border bg-surface px-2 text-[12px] tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-text-muted mb-0.5">Площадка</label>
                      <select aria-label="Площадка" disabled={released}
                        value={p.merchantId ?? ''}
                        onChange={(e) =>
                          updatePaymentMut.mutate({
                            paymentId: p.id,
                            patch: { merchantId: e.target.value },
                          })
                        }
                        className={cn(
                          'w-full h-[28px] rounded-md border bg-surface px-1.5 text-[11px]',
                          !p.merchantId ? 'border-warning/70 text-warning' : 'border-border',
                        )}
                      >
                        <option value="" disabled>Площадка</option>
                        {merchants.map((m) => {
                          const shiftCoef = resolveMerchantCoefficientForShift(m, order.shiftPeriod);
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name} ({Number(shiftCoef)})
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  {(p.bankName || p.requisite || p.comment) && (
                    <div className="text-[11px] text-text-muted break-words">
                      {[p.bankName, p.requisite, p.comment].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}

          {!released && !readOnly && (
          <div className="rounded-lg border border-border bg-elevated p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[12px] font-medium text-text-primary">Добавить платёж</div>
              {selectedMerchant && previewCoef !== null ? (
                <div className="text-[11px] text-text-muted tabular-nums">
                  Коэф ({SHEET_SHIFT_PERIOD_LABELS[order.shiftPeriod]}):{' '}
                  <span className="text-text-primary font-medium">{previewCoef}</span>
                  {previewEffectiveUsdt !== null && previewUsdtInput > 0 && (
                    <span className="text-accent ml-1.5">→ {previewEffectiveUsdt.toFixed(2)} $</span>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-warning">Выберите площадку</div>
              )}
            </div>
            <div className="payment-fields grid grid-cols-3 gap-2">
              <Input
                value={payRub}
                 onChange={(e) => setPayRub(e.target.value)}
                onKeyDown={(e) => {
                   if (e.key === 'Enter' && payRub.trim() && payUsdt.trim() && selectedMerchant && !addPaymentMut.isPending) {
                    addPaymentMut.mutate();
                  }
                }}
                placeholder="Рубли"
                className="h-[32px] text-[12px] tabular-nums"
              />
              <Input
                value={payUsdt}
                 onChange={(e) => setPayUsdt(e.target.value)}
                placeholder="Доллары $"
                className="h-[32px] text-[12px] tabular-nums"
              />
              <select
                aria-label="Площадка нового платежа" required
                value={payMerchantId}
                onChange={(e) => setPayMerchantId(e.target.value)}
                className="h-[32px] w-full rounded-md border border-border bg-surface px-2 text-[12px] text-text-primary"
              >
                <option value="" disabled>Площадка</option>
                {merchants.map((m) => {
                  const shiftCoef = resolveMerchantCoefficientForShift(m, order.shiftPeriod);
                  return (
                    <option key={m.id} value={m.id}>
                      {m.name} ({Number(shiftCoef)})
                    </option>
                  );
                })}
              </select>
            </div>
            {order.phones.length > 0 && (
              <select
                value={payPhoneId}
                onChange={(e) => setPayPhoneId(e.target.value)}
                className="h-[30px] w-full rounded-md border border-border bg-surface px-2 text-[12px] text-text-primary"
              >
                {order.phones.map((ph, idx) => (
                  <option key={ph.id} value={ph.id}>
                    Номер {idx + 1}: {ph.phone}
                    {ph.bankName ? ` · ${ph.bankName}` : ''}
                    {ph.fullName ? ` · ${ph.fullName}` : ''}
                  </option>
                ))}
              </select>
            )}
            <div className="payment-actions flex gap-2">
              <select
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value as SheetPaymentStatus)}
                aria-label="Статус нового платежа"
                className={cn(
                  'h-[30px] rounded-md border px-2 text-[11px] font-medium shrink-0 focus:outline-none',
                  payStatus === SheetPaymentStatus.LOST
                    ? 'border-danger bg-critical text-white'
                    : 'border-border bg-surface text-text-primary',
                )}
              >
                <option value={SheetPaymentStatus.PAID}>Проведён</option>
                <option value={SheetPaymentStatus.LOST}>Потеряшка</option>
              </select>
              <Input
                value={payComment}
                onChange={(e) => setPayComment(e.target.value)}
                placeholder="Комментарий к платежу"
                className="h-[30px] text-[12px]"
              />
              <Button
                size="sm"
                variant="primary"
                 disabled={!payRub.trim() || !payUsdt.trim() || !selectedMerchant || addPaymentMut.isPending}
                onClick={() => addPaymentMut.mutate()}
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить
              </Button>
            </div>
          </div>
          )}
        </div>
        )}
      </fieldset>

      <div className="px-4 py-3 border-t border-border flex items-center justify-between">
        <Button
          size="sm"
          variant="danger"
          disabled={readOnly || deleteOrderMut.isPending}
          onClick={() => {
            if (window.confirm(`Удалить заявку №${order.dailyNumber}?`)) {
              deleteOrderMut.mutate();
            }
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Удалить заявку
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Закрыть
        </Button>
      </div>

      <LostCaseModal
        open={Boolean(lostDraft)}
        preview={lostDraft?.preview ?? null}
        isPending={updatePaymentMut.isPending}
        onClose={() => setLostDraft(null)}
        onConfirm={({ platformOrderId, comment: caseComment }) => {
          if (!lostDraft) return;
          if (lostDraft.mode === 'existing' && lostDraft.paymentId) {
            updatePaymentMut.mutate(
              {
                paymentId: lostDraft.paymentId,
                patch: {
                  status: SheetPaymentStatus.LOST,
                  platformOrderId,
                  comment: caseComment,
                },
              },
              { onSuccess: () => setLostDraft(null) },
            );
          }
        }}
      />
    </div>
  );
}
