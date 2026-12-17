import { useEffect, useRef, useState } from 'react';
import {
  formatDateTime,
  formatRub,
  formatUsdt,
  resolveMerchantCoefficientForShift,
  SheetPaymentStatus,
  type OrderMerchantConfigDto,
  type SheetOrderDto,
  type SheetPaymentDto,
} from '@processing/shared';
import { Plus, Trash2 } from '../shared/ui/icons';
import {
  existingReceiptRecipient,
  newReceiptRecipient,
  receiptPhoneId,
  receiptPhoneLabel,
  receiptRub,
  receiptUsdt,
  withReceiptId,
  type ReceiptAttempt,
} from '../shared/lib/receiptInput';
import { LostCaseModal, type LostCasePreviewInfo } from './LostCaseModal';
import type { OrderEdits } from './useOrderEdits';

interface Props {
  order: SheetOrderDto;
  viewedId?: string;
  selection: string | null;
  setSelection: (id: string | null) => void;
  displayNumber: number;
  merchants: OrderMerchantConfigDto[];
  edits: OrderEdits;
  readOnly: boolean;
  released: boolean;
  dirty: (edited: boolean) => void;
}

type CaseDetails = { platformOrderId: string | null; comment: string | null };

export function OrderPayments({
  order,
  viewedId,
  selection,
  setSelection,
  displayNumber,
  merchants,
  edits,
  readOnly,
  released,
  dirty,
}: Props) {
  const [rub, setRub] = useState('');
  const [usdt, setUsdt] = useState('');
  const [merchantId, setMerchant] = useState('');
  const [comment, setComment] = useState('');
  const [status, setStatus] = useState<SheetPaymentStatus>(SheetPaymentStatus.PAID);
  const [lost, setLost] = useState<{
    preview: LostCasePreviewInfo;
    payment?: SheetPaymentDto;
  } | null>(null);
  const attempt = useRef<ReceiptAttempt | null>(null);
  const selected = receiptPhoneId(order.phones, selection);
  const previous = useRef(selected);
  useEffect(() => {
    if (previous.current && !order.phones.some((p) => p.id === previous.current)) {
      setSelection(order.phones.length || rub || usdt || merchantId || comment ? '' : null);
    }
    previous.current = selected;
  }, [order.phones, selected, rub, usdt, merchantId, comment, setSelection]);
  const hasDraft = Boolean(
    rub.trim() ||
    usdt.trim() ||
    merchantId ||
    comment.trim() ||
    selection ||
    status === SheetPaymentStatus.LOST,
  );
  useEffect(() => {
    dirty(hasDraft);
  }, [hasDraft, dirty]);
  const rubAmount = receiptRub(rub);
  const usdtAmount = receiptUsdt(usdt);
  const merchant = merchants.find((m) => m.id === merchantId);
  const ratio = merchant
    ? Number(resolveMerchantCoefficientForShift(merchant, order.shiftPeriod))
    : null;
  const locked = readOnly || released;
  const pending = edits.count > 0;
  const invalid =
    Number(order.rate) <= 0
      ? 'Сначала укажите курс в основной информации'
      : Object.keys(edits.errors).length
        ? 'Исправьте несохранённые поля'
        : Object.keys(edits.values).some((key) => key.startsWith('/new/'))
          ? 'Сохраните новый реквизит или отмените его добавление'
          : selected === null || (selection === '' && !order.phones.length)
            ? 'Выберите реквизит для чека'
            : !rubAmount
              ? 'Укажите сумму в рублях больше нуля, до двух знаков после запятой'
              : !usdtAmount
                ? 'Укажите положительную сумму USDT с чека'
                : '';
  const base = {
    dailyNumber: displayNumber,
    orderNumber: order.orderNumber,
    telegram: order.telegram,
    telegramId: order.telegramId,
  };

  function reset() {
    attempt.current = null;
    setLost(null);
    setRub('');
    setUsdt('');
    setComment('');
    setSelection(null);
    setStatus(SheetPaymentStatus.PAID);
    setMerchant('');
  }

  function submit(details?: CaseDetails) {
    if (locked || invalid || edits.pending.current || !merchant || !rubAmount || !usdtAmount)
      return;
    if (status === SheetPaymentStatus.LOST && !details) {
      setLost({
        preview: {
          ...base,
          ...newReceiptRecipient(order, selected),
          rubAmount,
          usdtAmount,
          merchantName: merchant.name,
          initialComment: comment,
        },
      });
      return;
    }
    const body = withReceiptId(attempt, {
      rubAmount,
      usdtAmount,
      merchantId,
      status,
      comment: comment.trim() || null,
      ...(selected && { phoneId: selected }),
      ...details,
    });
    edits.save({ method: 'post', path: '/payments', body, saved: reset });
  }

  function merchantOptions() {
    return (
      <>
        <option value="" disabled>
          Не выбрана
        </option>
        {merchants.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name} · ×{Number(resolveMerchantCoefficientForShift(m, order.shiftPeriod))}
          </option>
        ))}
      </>
    );
  }
  const statuses = (
    <>
      <option value={SheetPaymentStatus.PAID}>Проведён</option>
      <option value={SheetPaymentStatus.LOST}>Потеряшка</option>
    </>
  );

  return (
    <div className="oc-payments">
      {released && !readOnly && (
        <p className="oc-note">
          Чтобы исправить суммы или чеки, верните статус «Нерелиз» в основной информации.
        </p>
      )}
      {!locked && (
        <form
          className="oc-new-payment"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="oc-between">
            <h3>Новый чек</h3>
            {hasDraft && (
              <button type="button" className="oc-link" disabled={pending} onClick={reset}>
                Очистить
              </button>
            )}
          </div>
          <fieldset disabled={pending} className="oc-stack">
            {order.phones.length > 0 && (
              <label className="oc-field">
                Реквизит для чека
                <select
                  value={selected ?? ''}
                  data-chosen={Boolean(selected)}
                  required
                  onChange={(e) => setSelection(e.target.value)}
                >
                  <option value="" disabled>
                    Выберите получателя
                  </option>
                  {order.phones.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      {i + 1}.{' '}
                      {receiptPhoneLabel({
                        ...p,
                        fullName: newReceiptRecipient(order, p.id).fullName,
                      })}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {selected && (
              <p className="oc-note oc-chosen" aria-live="polite">
                {order.phones.length > 1 && selected !== viewedId && (
                  <span className="block text-warning">В строке выбран другой реквизит</span>
                )}
                {receiptPhoneLabel({
                  ...order.phones.find((p) => p.id === selected)!,
                  fullName: newReceiptRecipient(order, selected).fullName,
                })}
              </p>
            )}
            <div className="oc-pair">
              <label className="oc-field">
                Сумма, ₽
                <input
                  data-new-rub=""
                  autoComplete="off"
                  aria-label="Сумма чека в рублях"
                  inputMode="decimal"
                  placeholder="Рубли"
                  value={rub}
                  onChange={(e) => setRub(e.target.value)}
                />
              </label>
              <label className="oc-field">
                Сумма, USDT
                <input
                  aria-label="Сумма чека в USDT"
                  inputMode="decimal"
                  placeholder="USDT"
                  value={usdt}
                  onChange={(e) => setUsdt(e.target.value)}
                />
              </label>
            </div>
            <div className="oc-pair">
              <label className="oc-field">
                {merchant ? 'Площадка' : <span className="text-warning">Выберите площадку</span>}
                <select
                  aria-label="Площадка нового платежа"
                  aria-invalid={!merchant}
                  value={merchantId}
                  onChange={(e) => setMerchant(e.target.value)}
                  required
                >
                  {merchantOptions()}
                </select>
              </label>
              <label className="oc-field">
                Статус чека
                <select
                  aria-label="Статус нового платежа"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SheetPaymentStatus)}
                >
                  {statuses}
                </select>
              </label>
            </div>
            <input
              aria-label="Комментарий к платежу"
              placeholder="Комментарий к платежу"
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <div className="oc-between oc-submit">
              <span className="oc-note">
                {invalid ||
                  (ratio !== null && usdtAmount
                    ? 'С учётом коэффициента · ' + formatUsdt(Number(usdtAmount) * ratio)
                    : '')}
              </span>
              <button
                type="submit"
                className="oc-primary"
                disabled={!merchant || Boolean(invalid) || pending}
              >
                <Plus />
                Сохранить чек
              </button>
            </div>
          </fieldset>
        </form>
      )}

      <h3>
        Чеки <span>{order.payments.length}</span>
      </h3>
      {!order.payments.length && <p className="oc-note">Пока нет чеков.</p>}
      {order.payments.map((p, idx) => {
        const path = '/payments/' + p.id;
        const isLost = p.status === SheetPaymentStatus.LOST;
        const recipient = existingReceiptRecipient(order, p);
        return (
          <article key={p.id} className="oc-payment" data-lost={isLost}>
            <div className="oc-between">
              <strong>
                Чек №{idx + 1} <span>· {formatDateTime(p.createdAt, undefined, 'time')}</span>
              </strong>
              <select
                aria-label={'Статус платежа ' + (idx + 1)}
                value={p.status}
                disabled={readOnly || pending}
                onChange={(e) => {
                  if (e.target.value === SheetPaymentStatus.LOST) {
                    setLost({
                      payment: p,
                      preview: {
                        ...base,
                        ...recipient,
                        merchantName: p.merchantName,
                        rubAmount: p.rubAmount,
                        usdtAmount: p.usdtAmount,
                        initialPlatformOrderId: p.platformOrderId,
                        initialComment: p.comment,
                      },
                    });
                  } else {
                    edits.save({ path, body: { status: e.target.value } });
                  }
                }}
              >
                {statuses}
              </select>
              {!locked && (
                <button
                  type="button"
                  className="oc-icon oc-remove"
                  title="Удалить платёж"
                  disabled={pending}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Удалить чек №' + (idx + 1) + ' на ' + formatRub(p.rubAmount) + '?',
                      )
                    ) {
                      edits.save({
                        method: 'delete',
                        path,
                        saved: () =>
                          edits.discard(
                            Object.keys(edits.values).filter((k) => k.startsWith(path)),
                          ),
                      });
                    }
                  }}
                >
                  <Trash2 />
                </button>
              )}
            </div>
            <p className="oc-note">
              {[recipient.bankName, recipient.requisite, recipient.fullName]
                .filter(Boolean)
                .join(' · ') || 'Нет данных о получателе'}
            </p>
            <div className="oc-triple">
              <label className="oc-field">
                Рубли
                <input
                  aria-label="Рубли"
                  inputMode="decimal"
                  readOnly={locked}
                  {...edits.bind(path + '/rub', p.rubAmount, 'rubAmount', path, true)}
                />
              </label>
              <label className="oc-field">
                USDT
                <input
                  aria-label="Доллары $"
                  inputMode="decimal"
                  readOnly={locked}
                  {...edits.bind(path + '/usdt', p.usdtAmount, 'usdtAmount', path, true)}
                />
              </label>
              <label className="oc-field">
                Площадка
                <select
                  aria-label="Площадка"
                  disabled={locked || pending}
                  value={p.merchantId ?? ''}
                  onChange={(e) => edits.save({ path, body: { merchantId: e.target.value } })}
                >
                  {p.merchantId && !merchants.some((m) => m.id === p.merchantId) && (
                    <option value={p.merchantId}>{p.merchantName}</option>
                  )}
                  {merchantOptions()}
                </select>
              </label>
            </div>
            <div className="oc-note">
              {p.coefficient === null
                ? 'Нет площадки'
                : 'Коэффициент ×' + Number(p.coefficient) + ' · ' + formatUsdt(p.effectiveUsdt)}
              {p.comment && <p>{p.comment}</p>}
            </div>
          </article>
        );
      })}
      <LostCaseModal
        open={Boolean(lost)}
        preview={lost?.preview ?? null}
        isPending={pending}
        onClose={() => {
          if (!pending) setLost(null);
        }}
        onConfirm={(details) => {
          if (!lost || edits.pending.current || readOnly) return;
          if (!lost.payment) {
            submit(details);
            return;
          }
          edits.save({
            path: '/payments/' + lost.payment.id,
            body: { status: SheetPaymentStatus.LOST, ...details },
            saved: () => setLost(null),
          });
        }}
      />
    </div>
  );
}
