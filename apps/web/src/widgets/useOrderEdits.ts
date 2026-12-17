import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SheetOrderDto } from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { submitReceipt } from '../shared/api/submitReceipt';
import { useWorkspaceStore } from '../shared/store/workspaceStore';

type Change = {
  path?: string;
  body?: Record<string, unknown>;
  method?: 'post' | 'patch' | 'delete';
  saved?: () => void;
  fields?: Record<string, string>;
};

// Only keep edits, not a second copy of the order. The live query still updates untouched fields.
export function useOrderEdits(order: SheetOrderDto, onUpdated: (order: SheetOrderDto) => void) {
  const client = useQueryClient();
  const notify = useWorkspaceStore(s => s.pushToast);
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const pending = useRef(0);
  const [count, setCount] = useState(0);
  const [lastSaved, setLastSaved] = useState(false);

  function change(key: string, value: string) {
    setValues(prev => ({ ...prev, [key]: value }));
    setErrors(prev => without(prev, [key]));
  }

  function discard(keys: string[]) {
    setValues(prev => without(prev, keys));
    setErrors(prev => without(prev, keys));
  }

  function fail(key: string, message: string) {
    setErrors(prev => ({ ...prev, [key]: message }));
  }

  const mutation = useMutation({
    scope: { id: 'order-' + order.id },
    mutationFn: ({ method = 'patch', path = '', body }: Change) => {
      const url = '/sheet-orders/' + order.id + path;
      if (method === 'post' && path === '/payments' && body) return submitReceipt(order.id, body);
      return method === 'delete'
        ? api.delete<{ order: SheetOrderDto }>(url)
        : api[method]<{ order: SheetOrderDto; warning?: string | null }>(url, body);
    },
    onSuccess: async (result, task) => {
      const queryKey = ['sheet-orders', 'detail', order.id];
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, result.order);
      onUpdated(result.order);
      const fields = task.fields ?? {};
      setValues(prev => without(prev, Object.keys(fields).filter(k => prev[k] === fields[k])));
      setErrors(prev => without(prev, Object.keys(fields)));
      setLastSaved(true);
      task.saved?.();
      if ('warning' in result && typeof result.warning === 'string' && result.warning) {
        notify({ title: 'Внимание', description: result.warning, variant: 'warning' });
      }
      if (task.path?.startsWith('/payments')) void client.invalidateQueries({ queryKey: ['lost-payments'] });
      if (task.body?.statusId || task.path === '/handover') {
        void client.invalidateQueries({ queryKey: ['handovers'] });
        void client.invalidateQueries({ queryKey: ['shifts'] });
      }
    },
    onError: (error, task) => {
      if (error instanceof ApiError && error.code === 'CANCELLED') {
        discard(Object.keys(task.fields ?? {}));
        return;
      }
      const message = error instanceof ApiError ? error.message : 'Проверьте соединение и повторите попытку.';
      for (const key of Object.keys(task.fields ?? {})) fail(key, message);
      notify({ title: 'Не удалось сохранить', description: message, variant: 'danger' });
      void client.invalidateQueries({ queryKey: ['sheet-orders'] });
    },
    onSettled: () => { setCount(--pending.current); },
  });

  function save(task: Change) {
    setCount(++pending.current);
    mutation.mutate(task);
  }

  function bind(key: string, original: string | null, field: string, path = '', numeric = false) {
    const value = values[key] ?? original ?? '';
    return {
      value,
      'aria-invalid': Boolean(errors[key]),
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(key, event.target.value),
      onBlur: () => {
        if (values[key] === undefined) return;
        const clean = numeric ? value.trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.') : value.trim();
        if (clean === (original ?? '') && !pending.current) return discard([key]);
        if (!clean && (numeric || field === 'phone')) return fail(key, 'Поле не может быть пустым.');
        if (numeric && !/^\d+(?:\.\d+)?$/.test(clean)) return fail(key, 'Проверьте число.');
        save({ path, body: { [field]: clean || null }, fields: { [key]: value } });
      },
    };
  }
  return { save, bind, change, discard, values, errors, count, pending, lastSaved };
}

function without(record: Record<string, string>, keys: string[]) {
  const result = { ...record };
  for (const key of keys) delete result[key];
  return result;
}

export type OrderEdits = ReturnType<typeof useOrderEdits>;
