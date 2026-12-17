import { useId, useLayoutEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import type { OrderAccountConfigDto } from '@processing/shared';
import { Check, ChevronDown, Search } from '../shared/ui/icons';
import '../styles/orderAccount.css';

interface OrderAccountPickerProps {
  accounts: OrderAccountConfigDto[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}

export function OrderAccountPicker({ accounts, value, onChange, disabled }: OrderAccountPickerProps) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const tabbing = useRef(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState('');
  const selected = accounts.find(account => account.id === value);
  const term = query.trim().toLowerCase();
  const options = term
    ? accounts.filter(account => account.name.toLowerCase().includes(term))
    : [{ id: '', name: 'Без аккаунта' }, ...accounts];
  const index = Math.max(0, options.findIndex(account => account.id === highlight));
  const active = options[index];
  const activeId = active && `${listId}-${index}`;

  function toggle(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery('');
      setHighlight(value);
    }
  }

  function select(id: string) {
    setOpen(false);
    if (id !== value) onChange(id);
  }

  useLayoutEffect(() => {
    if (!open || !activeId) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, activeId, query]);

  return (
    <Popover.Root open={open && !disabled} onOpenChange={toggle}>
      <Popover.Trigger
        ref={trigger}
        data-order-account=""
        className="oc-account-trigger"
        role="combobox"
        aria-label="Аккаунт"
        aria-describedby={`${listId}-value`}
        disabled={disabled}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            toggle(true);
          }
        }}
      >
        <span id={`${listId}-value`} title={selected?.name}>{selected?.name ?? 'Выберите аккаунт'}</span>
        <ChevronDown />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-order-account=""
          aria-label="Выбор аккаунта"
          className="oc-account-popup"
          sideOffset={5}
          align="start"
          collisionPadding={10}
          hideWhenDetached
          onOpenAutoFocus={event => {
            event.preventDefault();
            search.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={event => {
            if (tabbing.current) event.preventDefault();
            tabbing.current = false;
          }}
          onEscapeKeyDown={event => event.stopPropagation()}
          onClick={event => event.stopPropagation()}
        >
          <div className="oc-account-search">
            <Search />
            <input
              ref={search}
              type="text"
              role="searchbox"
              aria-label="Поиск аккаунта"
              aria-controls={listId}
              aria-activedescendant={activeId}
              placeholder="Найти аккаунт"
              autoComplete="off"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setHighlight('');
              }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Tab') {
                  // Continue through the form from the trigger, not the portalled list.
                  event.stopPropagation();
                  tabbing.current = true;
                  trigger.current?.focus({ preventScroll: true });
                  setOpen(false);
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  if (active) select(active.id);
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  const next = options[(index + step + options.length) % options.length];
                  if (next) setHighlight(next.id);
                }
              }}
            />
          </div>
          <div id={listId} role="listbox" aria-label="Аккаунты" className="oc-account-list">
            {options.map((account, i) => (
              <div
                key={account.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={account.id === value}
                data-active={index === i}
                onMouseDown={event => event.preventDefault()}
                onClick={() => select(account.id)}
              >
                <span>{account.name}</span>
                {account.id === value && <Check />}
              </div>
            ))}
          </div>
          {!active && <div role="status" className="oc-account-empty">
            Аккаунт не найден. <button type="button" className="text-accent" onClick={() => {
              setQuery('');
              search.current?.focus();
            }}>Очистить поиск</button>
          </div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
