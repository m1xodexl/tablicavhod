import type { OrderBankConfigDto, SheetOrderDto, SheetOrderPhoneDto } from '@processing/shared';
import { newReceiptRecipient } from '../shared/lib/receiptInput';
import { CopyButton } from '../shared/ui/primitives';
import { Phone, Plus, Trash2 } from '../shared/ui/icons';
import type { OrderEdits } from './useOrderEdits';

interface Props {
  order: SheetOrderDto;
  activeId?: string;
  banks: OrderBankConfigDto[];
  edits: OrderEdits;
  readOnly: boolean;
  adding: boolean;
  setAdding: (adding: boolean) => void;
}

const custom = (name?: string | null) => name === 'Другое' || name === 'Другой';

export function OrderRecipients(props: Props) {
  const { order, adding, setAdding, readOnly } = props;
  return (
    <section className="oc-recipients">
      <div className="oc-between">
        <h3>Реквизиты ({order.phones.length || 1})</h3>
        {!readOnly && order.phones.length > 0 && !adding && (
          <button type="button" className="oc-link" onClick={() => setAdding(true)}>
            <Plus /> Добавить реквизит
          </button>
        )}
      </div>
      <Recipient {...props} index={0} item={order.phones[0]} />
      {order.phones.slice(1).map((item, index) => (
        <Recipient key={item.id} {...props} item={item} index={index + 1} />
      ))}
      {adding && <Recipient key="new" {...props} index={order.phones.length} />}
    </section>
  );
}

function Recipient({
  order,
  activeId,
  banks,
  edits,
  readOnly,
  setAdding,
  index,
  item,
}: Props & { item?: SheetOrderPhoneDto; index: number }) {
  const first = index === 0;
  const path = item ? '/phones/' + item.id : '';
  const key = first ? '/primary' : path || '/new';
  const source = item ?? (first ? order : null);
  const originalName = item ? newReceiptRecipient(order, item.id).fullName : source?.fullName;
  const keys = ['phone', 'fullName', 'bankId', 'bankName'].map((name) => key + '/' + name);
  const edited = keys.some((key) => edits.values[key] !== undefined);
  const field = (name: string, value: string | null = null) => {
    const input = edits.bind(key + '/' + name, value, name, path);
    return item || first ? input : { ...input, onBlur: undefined };
  };
  const phone = field('phone', source?.phone);
  const name = field('fullName', originalName);
  const bankKey = key + '/bankId';
  const bankId = edits.values[bankKey] ?? source?.bankId ?? '';
  const bank = banks.find((b) => b.id === bankId);
  const savedBank = source?.bankName;
  const bankName = field('bankName', custom(savedBank) ? '' : savedBank);
  const isCustom = custom(bank?.name);
  const shownBank = isCustom
    ? bankName.value
    : (bank?.name ?? (bankId === (source?.bankId ?? '') ? savedBank : ''));
  const legacyBank = !bankId && shownBank && edits.values[bankKey] === undefined;
  const disabled = readOnly || (!first && !item && edits.count > 0 && edited);
  const cancel = () => {
    edits.discard(keys);
    setAdding(false);
  };
  const save = () => {
    if (!phone.value.trim() || edits.pending.current) return;
    edits.save({
      path: '/phones',
      method: 'post',
      body: {
        phone: phone.value.trim(),
        fullName: name.value.trim() || null,
        bankId: bankId || null,
        bankName: shownBank?.trim() || null,
      },
      fields: Object.fromEntries(keys.map((k) => [k, edits.values[k] ?? ''])),
      saved: cancel,
    });
  };
  return (
    <div className="oc-person" data-chosen={order.phones.length > 1 && !!item && activeId === item.id}>
      <div className="oc-person-title">
        <span className="flex items-center gap-1">
          <Phone className="w-3 h-3 text-accent" />
          {item || first ? 'Реквизит ' + (index + 1) : 'Новый реквизит'}
          {order.phones.length > 1 && item && activeId === item.id && ' · Выбран'}
        </span>
        {item && !readOnly && (
          <button
            type="button"
            className="oc-icon oc-remove"
            title="Удалить реквизит"
            aria-label={'Удалить реквизит ' + (index + 1)}
            disabled={edits.count > 0}
            onClick={() => {
              if (window.confirm('Удалить реквизит ' + item.phone + '?')) {
                edits.save({ method: 'delete', path, saved: () => edits.discard(keys) });
              }
            }}
          >
            <Trash2 />
          </button>
        )}
      </div>
      <div className="oc-pair">
        <div className="oc-field">
          <label className="sr-only" htmlFor={key + '-phone'}>
            Телефон
          </label>
          <div className="oc-copy">
            <input
              id={key + '-phone'}
              {...phone}
              readOnly={disabled}
              autoFocus={!item && !first}
              placeholder="+7 …"
              type="tel"
              maxLength={64}
            />
            {phone.value && <CopyButton quiet value={phone.value} title="Скопировать телефон" />}
          </div>
        </div>
        <div className="oc-field">
          <label className="sr-only" htmlFor={key + '-bank'}>
            Банк
          </label>
          <div className="oc-copy">
            <select
              id={key + '-bank'}
              value={legacyBank ? 'legacy' : bankId}
              disabled={disabled}
              onChange={(event) => {
                const next = event.target.value;
                const selected = banks.find((b) => b.id === next);
                edits.change(bankKey, next);
                edits.discard([key + '/bankName']);
                if (item || first)
                  edits.save({
                    path,
                    body: { bankId: next || null, bankName: selected?.name ?? null },
                    fields: { [bankKey]: next },
                  });
              }}
            >
              <option value="">Выберите банк</option>
              {legacyBank && (
                <option value="legacy" disabled>
                  {shownBank}
                </option>
              )}
              {bankId && !bank && <option value={bankId}>{savedBank || 'Архивный банк'}</option>}
              {banks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            {shownBank && <CopyButton quiet value={shownBank} title="Скопировать банк" />}
          </div>
        </div>
      </div>
      {isCustom && (
        <input
          aria-label="Название банка"
          placeholder="Название банка"
          {...bankName}
          readOnly={disabled}
          maxLength={120}
        />
      )}
      <div className="oc-field">
        <label htmlFor={key + '-name'}>ФИО</label>
        <div className="oc-copy">
          <input
            id={key + '-name'}
            {...name}
            readOnly={disabled}
            placeholder="ФИО получателя"
            maxLength={160}
          />
          {name.value && <CopyButton quiet value={name.value} title="Скопировать ФИО" />}
        </div>
      </div>
      {!first && !item && !readOnly && (
        <div className="oc-end">
          <button type="button" className="oc-secondary" disabled={disabled} onClick={cancel}>
            Отмена
          </button>
          <button
            type="button"
            className="oc-primary"
            disabled={disabled || !phone.value.trim()}
            onClick={save}
          >
            Сохранить реквизит
          </button>
        </div>
      )}
    </div>
  );
}
