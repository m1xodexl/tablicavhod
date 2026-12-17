import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type OrderAccountConfigDto,
  type OrderBankConfigDto,
  type OrderMerchantConfigDto,
  type OrderSourceConfigDto,
  type OrderStatusConfigDto,
  type SheetOrderDto,
  formatDateTime,
  formatRub,
  formatUsdt,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { getDictBadgeClass, getDictOptionColor } from '../shared/lib/colors';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { ArrowRightLeft, Trash2, X } from '../shared/ui/icons';
import { Button, CopyButton, cn } from '../shared/ui/primitives';
import { OrderElapsed } from './Elapsed';
import { OrderProgress } from './OrderProgress';
import { OrderAccountPicker } from './OrderAccountPicker';
import { OrderPayments } from './OrderPayments';
import { OrderRecipients } from './OrderRecipients';
import { useOrderEdits } from './useOrderEdits';
import '../styles/orderCard.css';

interface SheetOrderPanelProps {
  order: SheetOrderDto;
  viewedId?: string;
  displayNumber: number;
  isNewOrder: boolean;
  leaveGuard: MutableRefObject<(() => boolean) | null>;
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

export function SheetOrderPanel({
  order,
  viewedId,
  displayNumber,
  isNewOrder,
  leaveGuard,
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
  const client = useQueryClient();
  const notify = useWorkspaceStore((s) => s.pushToast);
  const panel = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(initialTab);
  const [adding, setAdding] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const [message, setMessage] = useState('');
  const [paymentDraft, setPaymentDraft] = useState(false);
  const [receiptRecipient, setReceiptRecipient] = useState<string | null>(null);
  const edits = useOrderEdits(order, onOrderUpdated);
  const busy = edits.count > 0;
  const error = Object.values(edits.errors)[0];
  const draft = Boolean(Object.keys(edits.values).length || message.trim() || paymentDraft);
  const released = (order.statusWorkflowName ?? order.statusName)?.trim().toLowerCase() === 'релиз';
  const remaining = Number(order.remainingRub);
  const transferAllowed =
    !readOnly &&
    !released &&
    remaining > 0 &&
    !['TRANSFERRED', 'ASSIGNED', 'OPEN'].includes(order.handoverState ?? '');
  const labels: Record<string, string> = {
    CLAIMED: order.handoverFromEmployeeName
      ? 'Принята от ' + order.handoverFromEmployeeName
      : 'Принята',
    TRANSFERRED: 'Передана сотруднику · ' + (order.handoverTargetEmployeeName ?? '—'),
    ASSIGNED: 'Назначена · ' + (order.handoverTargetEmployeeName ?? '—'),
    OPEN: 'Ожидает получения',
  };
  const handoverLabel = labels[order.handoverState ?? ''];
  const external = edits.bind('externalId', order.externalId, 'externalId');
  const availableAccounts =
    order.accountId && order.accountName && !accounts.some((a) => a.id === order.accountId)
      ? [
          {
            id: order.accountId,
            name: order.accountName,
            isActive: false,
            color: '',
            sortOrder: -1,
          },
          ...accounts,
        ]
      : accounts;

  const remove = useMutation({
    mutationFn: () => api.delete('/sheet-orders/' + order.id),
    onSuccess: () => {
      onOrderDeleted(order.id);
      void client.invalidateQueries({ queryKey: ['sheet-orders'] });
      notify({ title: 'Заявка №' + displayNumber + ' удалена', variant: 'default' });
    },
    onError: (err) =>
      notify({
        title: 'Не удалось удалить заявку',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      }),
  });

  function canLeave() {
    if (edits.pending.current || remove.isPending) {
      notify({ title: 'Дождитесь сохранения заявки', variant: 'default' });
      return false;
    }
    return !draft || window.confirm('Остались несохранённые данные. Закрыть заявку и сбросить их?');
  }
  function close() {
    if (canLeave()) onClose();
  }
  function show(next: 'info' | 'payments') {
    setTab(next);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  useEffect(() => {
    show(initialTab);
  }, [initialTab]);
  useEffect(() => {
    const trigger = document.activeElement;
    const target = isNewOrder
      ? panel.current?.querySelector<HTMLElement>('.oc-account-trigger')
      : panel.current;
    target?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, [isNewOrder]);
  useEffect(() => {
    leaveGuard.current = canLeave;
    const preventLoss = (event: BeforeUnloadEvent) => {
      if (draft || edits.pending.current) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('.scrim, [data-order-account][data-state="open"]')
      )
        return;
      if (event.target instanceof Element && event.target.closest('select, [data-order-account]'))
        return;
      if (transfer) setTransfer(false);
      else close();
    };
    const navigate = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      const link = event.target instanceof Element && event.target.closest('a[href]');
      if (!link || link.getAttribute('target') === '_blank' || panel.current?.contains(link))
        return;
      if (!canLeave()) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', navigate, true);
    window.addEventListener('beforeunload', preventLoss);
    window.addEventListener('keydown', escape);
    return () => {
      leaveGuard.current = null;
      document.removeEventListener('click', navigate, true);
      window.removeEventListener('beforeunload', preventLoss);
      window.removeEventListener('keydown', escape);
    };
  });

  return createPortal(
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={'Карточка заявки №' + displayNumber}
      className="workspace-panel-enter order-card"
    >
      <header className="order-panel-header border-b border-border bg-elevated">
        <div className="flex items-center gap-3">
          <h2 className="text-[16px] font-extrabold text-text-primary">Заявка №{displayNumber}</h2>
          <OrderElapsed order={order} />
        </div>
        <button
          type="button"
          onClick={close}
          className="order-panel-close rounded-md text-text-muted hover:text-text-primary hover:bg-hover"
          aria-label="Закрыть панель"
        >
          <X className="w-4 h-4" />
        </button>
        <div className="order-panel-details">
          <span className="truncate font-semibold text-text-secondary" title={order.employeeName}>
            {order.employeeName}
          </span>
          <span className="shrink-0">Обновлено {formatDateTime(order.updatedAt)}</span>
        </div>
        {order.externalId && (
          <div className="order-panel-external">
            <span className="shrink-0">ID биржи</span>
            <span className="truncate text-text-secondary" title={order.externalId}>
              {order.externalId}
            </span>
            <CopyButton value={order.externalId} />
          </div>
        )}
        {handoverLabel && (
          <div
            className={cn(
              'order-panel-transfer',
              order.handoverState === 'TRANSFERRED'
                ? 'text-warning'
                : order.handoverState === 'CLAIMED'
                  ? 'text-info'
                  : 'text-accent',
            )}
          >
            <ArrowRightLeft className="h-3 w-3 shrink-0" />
            <span>
              {handoverLabel}
              {order.handoverState === 'TRANSFERRED' && ' · Только просмотр'}
            </span>
          </div>
        )}
      </header>

      <div className="px-4 pt-3 border-b border-border flex items-center gap-4 bg-surface">
        <button
          type="button"
          aria-pressed={tab === 'info'}
          onClick={() => show('info')}
          className={cn(
            'pb-3 text-[13px] font-bold border-b-2 transition-colors',
            tab === 'info'
              ? 'border-accent text-text-primary'
              : 'border-transparent text-text-muted hover:text-text-primary',
          )}
        >
          Основная информация
        </button>
        <button
          type="button"
          aria-pressed={tab === 'payments'}
          onClick={() => show('payments')}
          className={cn(
            'pb-3 text-[13px] font-bold border-b-2 transition-colors',
            tab === 'payments'
              ? 'border-accent text-text-primary'
              : 'border-transparent text-text-muted hover:text-text-primary',
          )}
        >
          Платежи ({order.payments.length})
        </button>
      </div>

      <div ref={scroll} className="oc-scroll">
        {(order.comment || order.handoverComment) && (
          <div className="oc-comments space-y-1.5 border-b border-border bg-bg/70 px-4 py-2.5">
            {order.comment && (
              <div className="rounded-md border border-border bg-elevated/60 px-2.5 py-2">
                <div className="mb-0.5 text-[10px] font-semibold text-text-muted">
                  Комментарий к заявке
                </div>
                <p className="max-h-[96px] overflow-y-auto whitespace-pre-wrap break-words text-[12px] leading-5 text-text-primary">
                  {order.comment}
                </p>
              </div>
            )}
            {order.handoverComment && (
              <div className="rounded-md border border-accent/30 bg-accent/10 px-2.5 py-2">
                <div className="mb-0.5 text-[10px] font-semibold text-accent">
                  Комментарий при передаче
                </div>
                <p className="max-h-[96px] overflow-y-auto whitespace-pre-wrap break-words text-[12px] leading-5 text-text-primary">
                  {order.handoverComment}
                </p>
              </div>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="oc-error">
            {error} Исправьте значение или повторите ввод.
          </div>
        )}
        {order.hasIncompleteCalculation && (
          <p className="oc-note oc-balance">
            Расчёт неполный. Проверьте площадку и коэффициент в чеках.
          </p>
        )}
        <div hidden={tab !== 'info'}>
          <div className="grid grid-cols-2 gap-2.5 bg-elevated/60 border border-border rounded-lg p-3">
            <div>
              <div className="text-[11px] text-text-muted">Сумма заявки</div>
              <div className="text-[14px] font-semibold tabular-nums">
                {formatRub(order.rubAmount)}
              </div>
              <div className="text-[11px] text-text-muted tabular-nums">
                {formatUsdt(order.usdtAmount)}
              </div>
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
                {Number(order.remainingRub) < 0 ? 'Перелив' : 'Остаток'}{' '}
                {formatRub(Math.abs(Number(order.remainingRub)))}
              </div>
            </div>
            <div className="col-span-2">
              <OrderProgress order={order} />
            </div>
            <div>
              <div className="text-[11px] text-text-muted">Прибыль заявки ($)</div>
              <div className="text-[13px] font-semibold tabular-nums text-accent">
                {order.hasIncompleteCalculation ? '—' : formatUsdt(order.profitUsdt)}
              </div>
              <div className="text-[11px] text-text-muted tabular-nums">
                {order.hasIncompleteCalculation ? '—' : formatRub(order.profitRub)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-text-muted">
                Личная прибыль ({order.sourceName || 'источник'})
              </div>
              <div className="text-[13px] font-semibold tabular-nums text-success">
                {order.hasIncompleteCalculation || order.personalProfitNeedsReview
                  ? '—'
                  : formatUsdt(order.personalProfitUsdt)}
              </div>
            </div>
          </div>

          <div className="oc-stack mt-5">
            <div className="oc-pair">
              <label className="oc-field">
                ID заявки (с биржи)
                <input
                  aria-label="ID заявки (с биржи)"
                  readOnly={readOnly}
                  {...external}
                  placeholder="ID с биржи"
                  maxLength={64}
                />
              </label>
              <div className="oc-field">
                <span>Аккаунт</span>
                <OrderAccountPicker
                  accounts={availableAccounts}
                  value={order.accountId ?? ''}
                  disabled={readOnly}
                  onChange={(id) => edits.save({ body: { accountId: id || null } })}
                />
              </div>
            </div>
            <div className="oc-pair">
              <label className="oc-field">
                Источник
                <select
                  aria-label="Источник"
                  disabled={readOnly}
                  value={order.sourceId ?? ''}
                  onChange={(e) => edits.save({ body: { sourceId: e.target.value || null } })}
                >
                  <option value="">Не выбран</option>
                  {order.sourceId && !sources.some((s) => s.id === order.sourceId) && (
                    <option value={order.sourceId}>{order.sourceName}</option>
                  )}
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="oc-field">
                Статус
                <select
                  aria-label="Статус"
                  disabled={readOnly || busy}
                  value={order.statusId ?? ''}
                  className={getDictBadgeClass(order.statusColor)}
                  onChange={(e) => {
                    const statusId = e.target.value || null;
                    const next = statuses.find((s) => s.id === statusId);
                    if (
                      paymentDraft &&
                      (next?.workflowName ?? next?.name)?.toLowerCase() === 'релиз'
                    ) {
                      notify({
                        title: 'Сначала завершите ввод чека на вкладке платежей',
                        variant: 'warning',
                      });
                      return;
                    }
                    edits.save({ body: { statusId } });
                  }}
                >
                  {!order.statusId && <option value="">Без статуса</option>}
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id} style={{ color: getDictOptionColor(s.color) }}>
                      ● {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="oc-pair">
              <label className="oc-field">
                Telegram
                <input
                  aria-label="Telegram"
                  {...edits.bind('telegram', order.telegram, 'telegram')}
                  placeholder="@username"
                  maxLength={120}
                  readOnly={readOnly}
                />
              </label>
              <label className="oc-field">
                Telegram ID
                <input
                  aria-label="Телеграм ID"
                  {...edits.bind('telegramId', order.telegramId, 'telegramId')}
                  placeholder="ID в Telegram"
                  maxLength={64}
                  readOnly={readOnly}
                />
              </label>
            </div>
            <div className="oc-pair">
              <label className="oc-field">
                Курс
                <input
                  aria-label="Курс"
                  inputMode="decimal"
                  {...edits.bind('rate', Number(order.rate) ? order.rate : '', 'rate', '', true)}
                  placeholder="Курс"
                  readOnly={readOnly || released}
                />
              </label>
              <label className="oc-field">
                Сумма заявки (RUB)
                <input
                  aria-label="Сумма заявки (RUB)"
                  inputMode="decimal"
                  {...edits.bind(
                    'rubAmount',
                    Number(order.rubAmount) ? order.rubAmount : '',
                    'rubAmount',
                    '',
                    true,
                  )}
                  placeholder="0,00"
                  readOnly={readOnly || released}
                />
              </label>
            </div>
            <label className="oc-field oc-comment">
              Комментарий
              <textarea
                aria-label="Комментарий"
                {...edits.bind('comment', order.comment, 'comment')}
                readOnly={readOnly}
                placeholder="Заметка по заявке"
                rows={3}
                maxLength={1000}
              />
            </label>
          </div>
          <OrderRecipients
            order={order}
            activeId={receiptRecipient || viewedId}
            edits={edits}
            banks={banks}
            readOnly={readOnly}
            adding={adding}
            setAdding={setAdding}
          />
          {transferAllowed && !transfer && (
            <button
              type="button"
              className="oc-secondary mt-4 w-full"
              onClick={() => {
                if (paymentDraft || error || Object.keys(edits.values).length) {
                  notify({
                    title: 'Сначала сохраните или отмените незавершённый ввод',
                    variant: 'warning',
                  });
                  return;
                }
                setTransfer(true);
              }}
            >
              Передать заявку другому сотруднику
            </button>
          )}
        </div>
        <div hidden={tab !== 'payments'}>
          <div className="oc-context">
            <span>{order.accountName || 'Аккаунт не выбран'}</span>
            <span className={getDictBadgeClass(order.statusColor)}>
              {order.statusName || 'Без статуса'}
            </span>
            {order.externalId && (
              <span>
                ID биржи {order.externalId}
                <CopyButton quiet value={order.externalId} />
              </span>
            )}
          </div>
          <OrderProgress order={order} />
          <OrderPayments
            order={order}
            viewedId={viewedId}
            selection={receiptRecipient}
            setSelection={setReceiptRecipient}
            displayNumber={displayNumber}
            edits={edits}
            merchants={merchants}
            released={released}
            readOnly={readOnly}
            dirty={setPaymentDraft}
          />
        </div>
      </div>
      {transfer && transferAllowed && (
        <div className="oc-handover">
          <p>
            Получатель начнёт с <strong>{formatRub(remaining)}</strong> и нулевой прибыли. Чеки и
            прибыль за оплаченную часть останутся у вас.
          </p>
          <textarea
            aria-label="Комментарий к передаче"
            placeholder="Комментарий к передаче"
            rows={2}
            value={message}
            maxLength={1000}
            disabled={busy}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="oc-end">
            <button
              type="button"
              className="oc-secondary"
              disabled={busy}
              onClick={() => {
                setTransfer(false);
                setMessage('');
              }}
            >
              Отмена
            </button>
            <button
              type="button"
              className="oc-primary"
              disabled={busy || paymentDraft || Boolean(error)}
              onClick={() => {
                if (edits.pending.current) return;
                edits.save({
                  method: 'post',
                  path: '/handover',
                  body: { comment: message.trim() || null },
                  saved: () => {
                    setTransfer(false);
                    setMessage('');
                    notify({ title: 'Заявка отправлена в «Передачки»', variant: 'success' });
                  },
                });
              }}
            >
              Подтвердить передачу
            </button>
          </div>
        </div>
      )}
      <footer className="px-4 py-3 border-t border-border flex items-center justify-between">
        <Button
          size="sm"
          variant="danger"
          disabled={readOnly || busy || remove.isPending}
          onClick={() => {
            if (window.confirm('Удалить заявку №' + displayNumber + '?')) remove.mutate();
          }}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Удалить заявку
        </Button>
        <Button size="sm" variant="secondary" onClick={close}>
          Закрыть
        </Button>
      </footer>
    </aside>,
    document.body,
  );
}
