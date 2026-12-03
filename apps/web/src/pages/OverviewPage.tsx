import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AggregatedFinancialSummary,
  EmployeeDto,
  EmployeeRole,
  LostPaymentsResponseDto,
  OrderMerchantConfigDto,
  OrderSourceConfigDto,
  OrderStatusConfigDto,
  SHEET_SHIFT_PERIOD_LABELS,
  SheetShiftPeriod,
  formatRate,
  formatRub,
  formatUsdt,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { getDictBadgeClass, getDictOptionColor } from '../shared/lib/colors';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { EmptyState, Input, cn } from '../shared/ui/primitives';

interface DashboardResponse {
  summary: AggregatedFinancialSummary;
  operational: {
    activeShiftsCount: number;
    ordersCount: number;
    releasedCount: number;
    unreleasedCount: number;
    handoverCount: number;
    paymentsCount: number;
    lostPaymentsCount: number;
  };
  daily: Array<{ date: string; usdt: number; netProfitUsdt: number; spreadPercent: number; count: number }>;
  byMerchant: Array<{
    id: string;
    name: string;
    groupName?: string | null;
    color?: string | null;
  } & AggregatedFinancialSummary>;
  byPlatform: Array<{ id: string; name: string } & AggregatedFinancialSummary>;
  byEmployee: Array<{ id: string; name: string } & AggregatedFinancialSummary>;
  recentOperations: Array<{
    id: string;
    publicId: string;
    employeeName: string;
    platformName: string;
    merchantName: string;
    rubAmount: string;
    usdtAmount: string;
    netProfitRub: string;
    netProfitUsdt: string;
    spreadPercent: string;
    status: string;
    statusColor?: string | null;
    createdAt: string;
  }>;
}

export function OverviewPage() {
  const navigate = useNavigate();
  const role = useWorkspaceStore((s) => s.employeeRole);
  const canFilterEmployees = role === EmployeeRole.TEAM_LEAD || (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN);

  const [period, setPeriod] = useState<'today' | 'yesterday' | 'week' | 'month' | 'prev_month' | 'all' | 'custom'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [shiftPeriod, setShiftPeriod] = useState('');

  const { data: dicts } = useQuery({
    queryKey: ['dictionaries', 'overview'],
    queryFn: () =>
      api.get<{
        merchants: OrderMerchantConfigDto[];
        statuses: OrderStatusConfigDto[];
        sources: OrderSourceConfigDto[];
      }>('/dictionaries'),
  });
  const merchants = dicts?.merchants ?? [];
  const statuses = dicts?.statuses ?? [];
  const sources = dicts?.sources ?? [];

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
    enabled: canFilterEmployees,
  });

  const qs = new URLSearchParams({ period });
  if (period === 'custom' && dateFrom) qs.set('dateFrom', dateFrom);
  if (period === 'custom' && dateTo) qs.set('dateTo', dateTo);
  if (employeeId) qs.set('employeeId', employeeId);
  if (merchantId) qs.set('merchantId', merchantId);
  if (statusId) qs.set('statusId', statusId);
  if (sourceId) qs.set('sourceId', sourceId);
  if (shiftPeriod) qs.set('shiftPeriod', shiftPeriod);

  const hasFilters = Boolean(employeeId || merchantId || statusId || sourceId || shiftPeriod);

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'dashboard', qs.toString()],
    queryFn: () => api.get<DashboardResponse>(`/analytics/dashboard?${qs.toString()}`),
  });

  const { data: lostData } = useQuery({
    queryKey: ['lost-payments', 'overview'],
    queryFn: () => api.get<LostPaymentsResponseDto>('/sheet-orders/lost-payments'),
    enabled: canFilterEmployees,
  });

  const s = data?.summary;
  const op = data?.operational;
  const lostSummary = lostData?.summary;

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-4">
      {/* Global Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-1 rounded-[6px] border border-border bg-surface p-0.5 text-[12px]">
          {[
            { id: 'today', label: 'Сегодня' },
            { id: 'yesterday', label: 'Вчера' },
            { id: 'week', label: 'Неделя' },
            { id: 'month', label: 'Месяц' },
            { id: 'prev_month', label: 'Прошлый месяц' },
            { id: 'all', label: 'Всё время' },
            { id: 'custom', label: 'Период' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id as typeof period)}
              className={cn(
                'rounded-[4px] px-2.5 py-1 transition-colors',
                period === p.id
                  ? 'bg-elevated font-medium text-text-primary'
                  : 'text-text-muted hover:text-text-primary',
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          {period === 'custom' && (
            <>
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-36 h-8 text-[12px]" />
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-36 h-8 text-[12px]" />
            </>
          )}
          {canFilterEmployees && (
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-8 rounded-[6px] border border-border bg-surface px-2 text-text-primary"
            >
              <option value="">Все сотрудники</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.displayName}</option>
              ))}
            </select>
          )}
          <select
            value={merchantId}
            onChange={(e) => setMerchantId(e.target.value)}
            className="h-8 rounded-[6px] border border-border bg-surface px-2 text-text-primary"
          >
            <option value="">Все площадки / мерчи</option>
            {merchants.map((m) => (
              <option key={m.id} value={m.id} style={{ color: getDictOptionColor(m.color) }}>
                {m.name}{m.groupName ? ` (${m.groupName})` : ''}
              </option>
            ))}
          </select>
          <select
            value={statusId}
            onChange={(e) => setStatusId(e.target.value)}
            className="h-8 rounded-[6px] border border-border bg-surface px-2 text-text-primary"
          >
            <option value="">Все статусы</option>
            {statuses.map((st) => (
              <option key={st.id} value={st.id} style={{ color: getDictOptionColor(st.color) }}>
                ● {st.name}
              </option>
            ))}
          </select>
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            className="h-8 rounded-[6px] border border-border bg-surface px-2 text-text-primary"
          >
            <option value="">Все источники</option>
            {sources.map((src) => (
              <option key={src.id} value={src.id}>
                {src.name}
              </option>
            ))}
          </select>
          <select
            value={shiftPeriod}
            onChange={(e) => setShiftPeriod(e.target.value)}
            className="h-8 rounded-[6px] border border-border bg-surface px-2 text-text-primary"
          >
            <option value="">Все смены</option>
            {Object.values(SheetShiftPeriod).map((sp) => (
              <option key={sp} value={sp}>
                {SHEET_SHIFT_PERIOD_LABELS[sp]}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setEmployeeId('');
                setMerchantId('');
                setStatusId('');
                setSourceId('');
                setShiftPeriod('');
              }}
              className="h-8 rounded-[6px] border border-border bg-elevated px-2.5 text-[11px] text-text-secondary hover:text-text-primary transition-colors"
            >
              Сбросить
            </button>
          )}
        </div>
      </div>

      {canFilterEmployees && (
        <div
          onClick={() => navigate('/lost-payments')}
          className="cursor-pointer rounded-[8px] border border-rose-500/50 bg-rose-950/25 hover:bg-rose-950/35 transition-colors px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-[4px] border border-rose-500/60 bg-rose-600/35 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
              Потеряшка
            </span>
            <div>
              <div className="text-[13px] font-semibold text-rose-200">
                Потеряшки по всем сотрудникам: {lostSummary?.totalCount ?? 0}
              </div>
              <div className="text-[12px] text-rose-300/80 tabular-nums">
                Сумма: {formatUsdt(lostSummary?.totalUsdt ?? '0.0000')}
              </div>
            </div>
          </div>
          <span className="rounded-[5px] border border-rose-500/50 bg-rose-600/25 px-3 py-1.5 text-[12px] font-medium text-rose-200">
            Открыть раздел «Потеряшки» →
          </span>
        </div>
      )}

      {isLoading || !s || !op ? (
        <div className="py-12 text-center text-[13px] text-text-muted">Расчёт показателей...</div>
      ) : (
        <>
          {/* Compact Financial KPI Strip */}
          <div className="rounded-[8px] border border-border bg-surface grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-border tabular-nums">
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Оборот USDT</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">{formatUsdt(s.totalUsdt)}</div>
              <div className="text-[11px] text-text-muted">{formatRub(s.totalRub)}</div>
            </div>
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Заявок / Чеков</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                {op.ordersCount} / {op.paymentsCount}
              </div>
              <div className="text-[11px] text-text-muted">
                Ср. чек {formatUsdt(s.operationsCount ? Number(s.totalUsdt) / s.operationsCount : 0)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Релиз / Нерелиз</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                <span className="text-success">{op.releasedCount}</span>
                <span className="text-text-muted"> / </span>
                <span className="text-amber-300">{op.unreleasedCount}</span>
              </div>
              <div className="text-[11px] text-text-muted">Передача: {op.handoverCount}</div>
            </div>
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Чистая прибыль</div>
              <div className={cn('mt-0.5 text-[15px] font-semibold', Number(s.totalNetProfitUsdt) >= 0 ? 'text-success' : 'text-danger')}>
                {formatUsdt(s.totalNetProfitUsdt, true)}
              </div>
              <div className="text-[11px] text-text-muted">{formatRub(s.totalNetProfitRub)}</div>
            </div>
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Ср. спред</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                {Number(s.weightedSpreadPercent).toFixed(2)}%
              </div>
            </div>
            <div className="p-3">
              <div className="text-[11px] uppercase text-text-muted">Ср. курс</div>
              <div className="mt-0.5 text-[15px] font-semibold text-text-primary">
                {formatRate(s.weightedBuyRate)}
              </div>
              <div className="text-[11px] text-text-muted">₽ за USDT</div>
            </div>
          </div>

          {/* Operational Strip */}
          <div className="rounded-[6px] border border-border bg-surface px-4 py-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-[12px] tabular-nums">
            <span>В смене: <strong>{op.activeShiftsCount}</strong></span>
            <span>Заявок: <strong>{op.ordersCount}</strong></span>
            <span>Релиз: <strong className="text-success">{op.releasedCount}</strong></span>
            <span>Нерелиз: <strong className="text-amber-300">{op.unreleasedCount}</strong></span>
            <span>Передача: <strong className="text-purple-300">{op.handoverCount}</strong></span>
            <span>Чеков: <strong>{op.paymentsCount}</strong></span>
            <span>Потеряшек: <strong className={op.lostPaymentsCount > 0 ? 'text-danger' : 'text-text-muted'}>{op.lostPaymentsCount}</strong></span>
          </div>

          {/* Charts */}
          {data.daily.length === 0 ? (
            <div className="rounded-[8px] border border-border bg-surface">
              <EmptyState title="Нет заявок за выбранный период" />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-[8px] border border-border bg-surface p-4">
                <div className="text-[13px] font-semibold text-text-primary mb-3">Оборот USDT по дням</div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--elevated)', borderColor: 'var(--border)', fontSize: '12px' }} />
                      <Bar dataKey="usdt" name="Оборот USDT" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-[8px] border border-border bg-surface p-4">
                <div className="text-[13px] font-semibold text-text-primary mb-3">Чистая прибыль USDT по дням</div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--elevated)', borderColor: 'var(--border)', fontSize: '12px' }} />
                      <Line type="monotone" dataKey="netProfitUsdt" name="Прибыль USDT" stroke="var(--success)" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Breakdowns & Recent */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-[8px] border border-border bg-surface overflow-hidden flex flex-col">
              <div className="border-b border-border px-4 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-text-primary">
                  Оборот и прибыль по площадкам
                </span>
                <span className="text-[11px] text-text-muted tabular-nums">
                  {data.byMerchant.length} из справочника
                </span>
              </div>
              <div className="max-h-[340px] overflow-y-auto">
                <table className="w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 z-10 border-b border-border bg-elevated/95 backdrop-blur-sm text-[11px] uppercase text-text-muted">
                    <tr>
                      <th className="px-3 py-2 text-left">Площадка</th>
                      <th className="px-3 py-2 text-left">Группа</th>
                      <th className="px-3 py-2 text-right">Чеков</th>
                      <th className="px-3 py-2 text-right">Оборот</th>
                      <th className="px-3 py-2 text-right">Чистая прибыль</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {data.byMerchant.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-text-muted">
                          В справочнике нет активных площадок
                        </td>
                      </tr>
                    ) : (
                      data.byMerchant.map((m) => {
                        const hasActivity = m.operationsCount > 0;
                        const profitNum = Number(m.totalNetProfitUsdt);
                        return (
                          <tr key={m.id} className="hover:bg-hover transition-colors">
                            <td className="px-3 py-2 font-medium text-text-primary">
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: getDictOptionColor(m.color) }}
                                />
                                <span className="truncate">{m.name}</span>
                              </span>
                            </td>
                            <td className="px-3 py-2 text-text-muted text-[11px]">
                              {m.groupName || '—'}
                            </td>
                            <td className={cn('px-3 py-2 text-right', !hasActivity && 'text-text-muted')}>
                              {m.operationsCount}
                            </td>
                            <td className={cn('px-3 py-2 text-right', !hasActivity && 'text-text-muted')}>
                              {formatUsdt(m.totalUsdt)}
                            </td>
                            <td
                              className={cn(
                                'px-3 py-2 text-right font-medium',
                                !hasActivity
                                  ? 'text-text-muted'
                                  : profitNum >= 0
                                    ? 'text-success'
                                    : 'text-danger',
                              )}
                            >
                              {formatUsdt(m.totalNetProfitUsdt, hasActivity)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-[8px] border border-border bg-surface overflow-hidden flex flex-col">
              <div className="border-b border-border px-4 py-2.5 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-text-primary">Последние заявки</span>
                <button type="button" onClick={() => navigate('/sheet')} className="text-[12px] text-accent hover:underline">
                  Все заявки
                </button>
              </div>
              <div className="max-h-[340px] overflow-y-auto">
                <table className="w-full border-collapse text-[12px]">
                  <thead className="sticky top-0 z-10 border-b border-border bg-elevated/95 backdrop-blur-sm text-[11px] uppercase text-text-muted">
                    <tr>
                      <th className="px-3 py-2 text-left">Заявка</th>
                      <th className="px-3 py-2 text-left">Площадка / мерч</th>
                      <th className="px-3 py-2 text-right">Сумма USDT</th>
                      <th className="px-3 py-2 text-right">Прибыль</th>
                      <th className="px-3 py-2 text-left">Статус</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {data.recentOperations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-text-muted">
                          За выбранный период заявок нет
                        </td>
                      </tr>
                    ) : (
                      data.recentOperations.map((o) => (
                        <tr key={o.id} onClick={() => navigate('/sheet')} className="hover:bg-hover cursor-pointer transition-colors">
                          <td className="px-3 py-2 font-mono text-text-primary">{o.publicId}</td>
                          <td className="px-3 py-2 text-text-secondary truncate max-w-[160px]">{o.merchantName}</td>
                          <td className="px-3 py-2 text-right">{formatUsdt(o.usdtAmount)}</td>
                          <td className={cn('px-3 py-2 text-right font-medium', Number(o.netProfitUsdt) >= 0 ? 'text-success' : 'text-danger')}>
                            {formatUsdt(o.netProfitUsdt, true)}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap',
                                getDictBadgeClass(o.statusColor),
                              )}
                            >
                              {o.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
