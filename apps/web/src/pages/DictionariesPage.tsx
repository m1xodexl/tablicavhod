import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  OrderAccountConfigDto,
  OrderBankConfigDto,
  OrderCategoryDto,
  OrderMerchantConfigDto,
  OrderSourceConfigDto,
  OrderStatusConfigDto,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { DICT_COLOR_OPTIONS, getDictBadgeClass } from '../shared/lib/colors';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, Input, cn } from '../shared/ui/primitives';

type DictTab = 'categories' | 'statuses' | 'sources' | 'accounts' | 'banks' | 'merchants';

interface DictionariesResponse {
  categories: OrderCategoryDto[];
  statuses: OrderStatusConfigDto[];
  sources: OrderSourceConfigDto[];
  accounts: OrderAccountConfigDto[];
  banks: OrderBankConfigDto[];
  merchants: OrderMerchantConfigDto[];
}

export function DictionariesPage() {
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [tab, setTab] = useState<DictTab>('merchants');
  const [newName, setNewName] = useState('');
  const [newPercent, setNewPercent] = useState('2.0');
  const [newSourcePct, setNewSourcePct] = useState('20');
  const [newGroupName, setNewGroupName] = useState('');
  const [newCoefficient, setNewCoefficient] = useState('1.0000');
  const [newNightCoef, setNewNightCoef] = useState('');
  const [newMorningCoef, setNewMorningCoef] = useState('');
  const [newEveningCoef, setNewEveningCoef] = useState('');
  const [newColor, setNewColor] = useState('blue');

  const { data } = useQuery({
    queryKey: ['dictionaries', 'all'],
    queryFn: () => api.get<DictionariesResponse>('/dictionaries?includeArchived=true'),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['dictionaries'] });
  };

  const createMut = useMutation({
    mutationFn: () => {
      if (tab === 'categories') {
        return api.post('/dictionaries/categories', {
          name: newName.trim(),
          profitPercent: newPercent.trim() ? newPercent.replace(',', '.').trim() : null,
          color: newColor,
        });
      }
      if (tab === 'merchants') {
        const base = newCoefficient.replace(',', '.').trim() || '1.0000';
        return api.post('/dictionaries/merchants', {
          name: newName.trim(),
          groupName: newGroupName.trim() || newName.trim(),
          coefficient: base,
          nightCoefficient: newNightCoef.replace(',', '.').trim() || base,
          morningCoefficient: newMorningCoef.replace(',', '.').trim() || base,
          eveningCoefficient: newEveningCoef.replace(',', '.').trim() || base,
          color: newColor,
        });
      }
      if (tab === 'sources') {
        return api.post('/dictionaries/sources', {
          name: newName.trim(),
          personalProfitPercent: newSourcePct.replace(',', '.').trim() || '20',
          color: newColor,
        });
      }
      return api.post(`/dictionaries/${tab}`, { name: newName.trim(), color: newColor });
    },
    onSuccess: () => {
      setNewName('');
      setNewNightCoef('');
      setNewMorningCoef('');
      setNewEveningCoef('');
      invalidate();
      pushToast({ title: 'Элемент добавлен', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Ошибка',
        description: err instanceof ApiError ? err.message : 'Не удалось создать элемент',
        variant: 'danger',
      });
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ kind, id, body }: { kind: DictTab; id: string; body: unknown }) =>
      api.patch(`/dictionaries/${kind}/${id}`, body),
    onSuccess: () => {
      invalidate();
      pushToast({ title: 'Сохранено', variant: 'success' });
    },
    onError: (err) => {
      pushToast({
        title: 'Ошибка',
        description: err instanceof ApiError ? err.message : 'Недостаточно прав или неверные данные',
        variant: 'danger',
      });
    },
  });

  const deleteMut = useMutation({
    mutationFn: ({ kind, id }: { kind: DictTab; id: string }) =>
      api.delete<{ archived: boolean; deleted: boolean }>(`/dictionaries/${kind}/${id}`),
    onSuccess: (res) => {
      invalidate();
      pushToast({
        title: res.archived ? 'Перенесено в архив (используется в заявках)' : 'Удалено',
        variant: 'default',
      });
    },
  });

  const categories = data?.categories ?? [];
  const merchants = data?.merchants ?? [];
  const simpleList =
    tab === 'statuses'
      ? (data?.statuses ?? [])
      : tab === 'sources'
        ? (data?.sources ?? [])
        : tab === 'accounts'
          ? (data?.accounts ?? [])
          : tab === 'banks'
            ? (data?.banks ?? [])
            : [];

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold text-text-primary">Справочники и проценты</h1>
          <p className="text-[12px] text-text-muted">
            Управление площадками/мерчами (коэффициенты), источниками (% личной прибыли), статусами, аккаунтами и банками.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-surface border border-border rounded-[8px] p-1">
          {[
            { id: 'merchants' as const, label: 'Площадки / мерчи' },
            { id: 'sources' as const, label: 'Источники' },
            { id: 'statuses' as const, label: 'Статусы' },
            { id: 'accounts' as const, label: 'Аккаунты' },
            { id: 'banks' as const, label: 'Банки' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'px-3 py-1.5 rounded-[6px] text-[12px] font-medium transition-colors',
                tab === t.id ? 'bg-accent text-white' : 'text-text-secondary hover:text-text-primary',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Добавление нового элемента */}
      <div className="bg-surface border border-border rounded-[10px] p-4 flex flex-wrap items-end gap-3">
        <div className="w-[240px]">
          <label className="block text-[11px] text-text-muted mb-1">Название</label>
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={
              tab === 'accounts'
                ? 'Например: Bybit VIP'
                : tab === 'banks'
                  ? 'Например: Сбербанк'
                  : 'Например: VIP Мерч'
            }
          />
        </div>
        {tab === 'categories' && (
          <div className="w-[140px]">
            <label className="block text-[11px] text-text-muted mb-1">Процент прибыли (%)</label>
            <Input
              value={newPercent}
              onChange={(e) => setNewPercent(e.target.value)}
              placeholder="2.0"
            />
          </div>
        )}
        {tab === 'merchants' && (
          <>
            <div className="w-[150px]">
              <label className="block text-[11px] text-text-muted mb-1">Укрупн. группа</label>
              <Input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Напр.: Ikra"
              />
            </div>
            <div className="w-[110px]">
              <label className="block text-[11px] text-text-muted mb-1">Баз. коэф.</label>
              <Input
                value={newCoefficient}
                onChange={(e) => setNewCoefficient(e.target.value)}
                placeholder="0.925"
              />
            </div>
            <div className="w-[90px]">
              <label className="block text-[11px] text-text-muted mb-1">Ночь</label>
              <Input
                value={newNightCoef}
                onChange={(e) => setNewNightCoef(e.target.value)}
                placeholder="авто"
              />
            </div>
            <div className="w-[90px]">
              <label className="block text-[11px] text-text-muted mb-1">Утро</label>
              <Input
                value={newMorningCoef}
                onChange={(e) => setNewMorningCoef(e.target.value)}
                placeholder="авто"
              />
            </div>
            <div className="w-[90px]">
              <label className="block text-[11px] text-text-muted mb-1">Вечер</label>
              <Input
                value={newEveningCoef}
                onChange={(e) => setNewEveningCoef(e.target.value)}
                placeholder="авто"
              />
            </div>
          </>
        )}
        {tab === 'sources' && (
          <div className="w-[150px]">
            <label className="block text-[11px] text-text-muted mb-1">Личная прибыль (%)</label>
            <Input
              value={newSourcePct}
              onChange={(e) => setNewSourcePct(e.target.value)}
              placeholder="20"
            />
          </div>
        )}
        <div className="w-[150px]">
          <label className="block text-[11px] text-text-muted mb-1">Цвет</label>
          <select
            value={newColor}
            onChange={(e) => setNewColor(e.target.value)}
            className="h-[34px] w-full rounded-[6px] border border-border bg-bg px-2.5 text-[13px] text-text-primary"
          >
            {DICT_COLOR_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <Button
          variant="primary"
          disabled={!newName.trim() || createMut.isPending}
          onClick={() => createMut.mutate()}
        >
          <Plus className="w-4 h-4" />
          Добавить
        </Button>
      </div>

      {/* Список элементов */}
      <div className="bg-surface border border-border rounded-[10px] overflow-hidden">
        <table className="w-full text-[13px]">
          <thead className="bg-elevated/60 border-b border-border text-[11px] text-text-muted">
            <tr>
              <th className="px-4 py-2.5 text-left">Название (редактируется)</th>
              {tab === 'categories' && <th className="px-4 py-2.5 text-left">Процент прибыли (%)</th>}
              {tab === 'merchants' && (
                <>
                  <th className="px-4 py-2.5 text-left">Группа (СПР)</th>
                  <th className="px-4 py-2.5 text-left">Ночь</th>
                  <th className="px-4 py-2.5 text-left">Утро</th>
                  <th className="px-4 py-2.5 text-left">Вечер</th>
                </>
              )}
              {tab === 'sources' && <th className="px-4 py-2.5 text-left">Личная прибыль (%)</th>}
              <th className="px-4 py-2.5 text-left">Цвет</th>
              <th className="px-4 py-2.5 text-left">Статус</th>
              <th className="px-4 py-2.5 text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            {tab === 'categories' &&
              categories.map((cat) => (
                <tr key={cat.id} className="border-b border-border/60">
                  <td className="px-4 py-2 font-medium">
                    <input
                      defaultValue={cat.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== cat.name) {
                          updateMut.mutate({ kind: 'categories', id: cat.id, body: { name: val } });
                        }
                      }}
                      className="h-[30px] w-[220px] rounded-[6px] border border-border bg-bg px-2.5 text-[12px] font-medium"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      defaultValue={cat.profitPercent ?? ''}
                      onBlur={(e) => {
                        const val = e.target.value.replace(',', '.').trim();
                        if ((val || null) !== cat.profitPercent) {
                          updateMut.mutate({
                            kind: 'categories',
                            id: cat.id,
                            body: { profitPercent: val || null },
                          });
                        }
                      }}
                      className="w-[100px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px] tabular-nums"
                      placeholder="Не задан"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <select
                      value={cat.color}
                      onChange={(e) =>
                        updateMut.mutate({ kind: 'categories', id: cat.id, body: { color: e.target.value } })
                      }
                      className="h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px]"
                    >
                      {DICT_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2 text-[12px]">{cat.isActive ? 'Активна' : 'Архив'}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate({ kind: 'categories', id: cat.id })}
                      className="p-1.5 text-text-muted hover:text-danger"
                      title="Удалить / архивировать"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}

            {tab === 'merchants' &&
              merchants.map((m) => (
                <tr key={m.id} className="border-b border-border/60">
                  <td className="px-4 py-2 font-medium flex items-center gap-2">
                    <span className={cn('inline-block w-2.5 h-2.5 rounded-full border', getDictBadgeClass(m.color))} />
                    <input
                      defaultValue={m.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== m.name) {
                          updateMut.mutate({ kind: 'merchants', id: m.id, body: { name: val } });
                        }
                      }}
                      className="h-[30px] w-[220px] rounded-[6px] border border-border bg-bg px-2.5 text-[12px] font-medium"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      defaultValue={m.groupName ?? ''}
                      onBlur={(e) => {
                        const val = e.target.value.trim() || null;
                        if (val !== m.groupName) {
                          updateMut.mutate({ kind: 'merchants', id: m.id, body: { groupName: val } });
                        }
                      }}
                      className="w-[140px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px]"
                      placeholder="Группа"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      defaultValue={m.nightCoefficient ?? m.coefficient}
                      onBlur={(e) => {
                        const val = e.target.value.replace(',', '.').trim();
                        if (val && val !== (m.nightCoefficient ?? m.coefficient)) {
                          updateMut.mutate({ kind: 'merchants', id: m.id, body: { nightCoefficient: val, coefficient: val } });
                        }
                      }}
                      className="w-[80px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px] tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      defaultValue={m.morningCoefficient ?? m.coefficient}
                      onBlur={(e) => {
                        const val = e.target.value.replace(',', '.').trim();
                        if (val && val !== (m.morningCoefficient ?? m.coefficient)) {
                          updateMut.mutate({ kind: 'merchants', id: m.id, body: { morningCoefficient: val } });
                        }
                      }}
                      className="w-[80px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px] tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      defaultValue={m.eveningCoefficient ?? m.coefficient}
                      onBlur={(e) => {
                        const val = e.target.value.replace(',', '.').trim();
                        if (val && val !== (m.eveningCoefficient ?? m.coefficient)) {
                          updateMut.mutate({ kind: 'merchants', id: m.id, body: { eveningCoefficient: val } });
                        }
                      }}
                      className="w-[80px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px] tabular-nums"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <select
                      value={m.color}
                      onChange={(e) =>
                        updateMut.mutate({ kind: 'merchants', id: m.id, body: { color: e.target.value } })
                      }
                      className="h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px]"
                    >
                      {DICT_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2 text-[12px]">{m.isActive ? 'Активен' : 'Архив'}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate({ kind: 'merchants', id: m.id })}
                      className="p-1.5 text-text-muted hover:text-danger"
                      title="Удалить / архивировать"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}

            {tab !== 'categories' &&
              tab !== 'merchants' &&
              simpleList.map((item) => (
                <tr key={item.id} className="border-b border-border/60">
                  <td className="px-4 py-2 font-medium flex items-center gap-2">
                    <span className={cn('inline-block w-2.5 h-2.5 rounded-full border', getDictBadgeClass(item.color))} />
                    <input
                      defaultValue={item.name}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== item.name) {
                          updateMut.mutate({ kind: tab, id: item.id, body: { name: val } });
                        }
                      }}
                      className="h-[30px] w-[220px] rounded-[6px] border border-border bg-bg px-2.5 text-[12px] font-medium"
                    />
                  </td>
                  {tab === 'sources' && (
                    <td className="px-4 py-2">
                      <input
                        defaultValue={(item as OrderSourceConfigDto).personalProfitPercent ?? '20'}
                        onBlur={(e) => {
                          const val = e.target.value.replace(',', '.').trim();
                          if (val && val !== (item as OrderSourceConfigDto).personalProfitPercent) {
                            updateMut.mutate({ kind: 'sources', id: item.id, body: { personalProfitPercent: val } });
                          }
                        }}
                        className="w-[90px] h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px] tabular-nums"
                      />
                    </td>
                  )}
                  <td className="px-4 py-2">
                    <select
                      value={item.color}
                      onChange={(e) =>
                        updateMut.mutate({ kind: tab, id: item.id, body: { color: e.target.value } })
                      }
                      className="h-[30px] rounded-[6px] border border-border bg-bg px-2 text-[12px]"
                    >
                      {DICT_COLOR_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2 text-[12px]">{item.isActive ? 'Активен' : 'Архив'}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate({ kind: tab, id: item.id })}
                      className="p-1.5 text-text-muted hover:text-danger"
                      title="Удалить / архивировать"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
