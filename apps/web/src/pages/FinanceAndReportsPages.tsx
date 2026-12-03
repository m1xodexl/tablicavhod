import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
  formatRub,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { EmptyState, cn } from '../shared/ui/primitives';

export function FinanceAnalyticsPage() {
  const [period, setPeriod] = useState<'week' | 'month' | 'prev_month'>('month');

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'finance', period],
    queryFn: () =>
      api.get<{
        summary: AggregatedFinancialSummary;
        prevSummary: AggregatedFinancialSummary;
        daily: Array<{ date: string; rub: number; netProfitRub: number; spreadPercent: number }>;
        byMerchant: Array<{ id: string; name: string } & AggregatedFinancialSummary>;
        byPlatform: Array<{ id: string; name: string } & AggregatedFinancialSummary>;
        byEmployee: Array<{ id: string; name: string } & AggregatedFinancialSummary>;
      }>(`/analytics/dashboard?period=${period}`),
  });

  const s = data?.summary;
  const p = data?.prevSummary;

  const pctDelta = (curr: string, prev: string) => {
    const c = Number(curr);
    const pr = Number(prev);
    if (!pr) return null;
    const d = ((c - pr) / Math.abs(pr)) * 100;
    return `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`;
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-text-primary">Финансовая аналитика</h2>
          <p className="text-[12px] text-text-secondary">
            Сравнение с предыдущим периодом, спред, рентабельность и разрезы по платёжным площадкам
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-[6px] border border-border bg-surface p-0.5 text-[12px]">
          {[
            { id: 'week', label: 'Неделя' },
            { id: 'month', label: 'Месяц' },
            { id: 'prev_month', label: 'Прошлый месяц' },
          ].map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setPeriod(x.id as typeof period)}
              className={cn(
                'rounded-[4px] px-2.5 py-1',
                period === x.id ? 'bg-elevated font-medium text-text-primary' : 'text-text-muted',
              )}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading || !s || !p ? (
        <div className="py-12 text-center text-[13px] text-text-muted">Расчёт аналитики...</div>
      ) : (
        <>
          <div className="rounded-[8px] border border-border bg-surface grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-border tabular-nums">
            <div className="p-3.5">
              <div className="text-[11px] uppercase text-text-muted">Оборот RUB</div>
              <div className="mt-1 text-[16px] font-semibold">{formatRub(s.totalRub)}</div>
              <div className="text-[11px] text-text-secondary">Пред. период: {pctDelta(s.totalRub, p.totalRub) ?? '—'}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] uppercase text-text-muted">Чистая прибыль</div>
              <div className={cn('mt-1 text-[16px] font-semibold', Number(s.totalNetProfitRub) >= 0 ? 'text-success' : 'text-danger')}>
                {formatRub(s.totalNetProfitRub, true)}
              </div>
              <div className="text-[11px] text-text-secondary">Пред. период: {pctDelta(s.totalNetProfitRub, p.totalNetProfitRub) ?? '—'}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] uppercase text-text-muted">Комиссии / Расходы</div>
              <div className="mt-1 text-[15px] font-semibold">{formatRub(s.totalFeesRub)}</div>
              <div className="text-[11px] text-text-muted">Доп. расходы: {formatRub(s.totalExpensesRub)}</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] uppercase text-text-muted">Ср. спред / Маржа</div>
              <div className="mt-1 text-[16px] font-semibold">{Number(s.weightedSpreadPercent).toFixed(2)}%</div>
              <div className="text-[11px] text-text-muted">Рентаб.: {Number(s.netMarginPercent).toFixed(2)}%</div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] uppercase text-text-muted">Ср. прибыль / оп.</div>
              <div className="mt-1 text-[16px] font-semibold">{formatRub(s.avgNetProfitRub, true)}</div>
              <div className="text-[11px] text-text-muted">Операций: {s.operationsCount}</div>
            </div>
          </div>

          {data.daily.length === 0 ? (
            <div className="rounded-[8px] border border-border bg-surface">
              <EmptyState title="Недостаточно данных за выбранный период" />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-[8px] border border-border bg-surface p-4">
                <div className="text-[13px] font-semibold text-text-primary mb-3">Динамика чистой прибыли RUB</div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.daily}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--elevated)', borderColor: 'var(--border)', fontSize: '12px' }} />
                      <Line type="monotone" dataKey="netProfitRub" name="Чистая прибыль RUB" stroke="var(--success)" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-[8px] border border-border bg-surface p-4">
                <div className="text-[13px] font-semibold text-text-primary mb-3">Чистая прибыль по платёжным площадкам</div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      layout="vertical"
                      data={(data.byMerchant.some((m) => m.operationsCount > 0)
                        ? data.byMerchant.filter((m) => m.operationsCount > 0)
                        : data.byMerchant.slice(0, 8)
                      ).map((m) => ({ name: m.name, profit: Number(m.totalNetProfitRub) }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" width={130} tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--elevated)', borderColor: 'var(--border)', fontSize: '12px' }} />
                      <Bar dataKey="profit" name="Чистая прибыль RUB" fill="var(--accent)" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Platform & Employee tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-[8px] border border-border bg-surface overflow-hidden">
              <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Разрез по площадкам</div>
              <table className="w-full text-[12px] border-collapse">
                <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Площадка</th>
                    <th className="px-3 py-2 text-right">Оборот RUB</th>
                    <th className="px-3 py-2 text-right">Комиссии</th>
                    <th className="px-3 py-2 text-right">Чистая прибыль</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {data.byPlatform.map((pl) => (
                    <tr key={pl.id} className="hover:bg-hover">
                      <td className="px-3 py-2 font-medium">{pl.name}</td>
                      <td className="px-3 py-2 text-right">{formatRub(pl.totalRub)}</td>
                      <td className="px-3 py-2 text-right">{formatRub(pl.totalFeesRub)}</td>
                      <td className={cn('px-3 py-2 text-right font-medium', Number(pl.totalNetProfitRub) >= 0 ? 'text-success' : 'text-danger')}>
                        {formatRub(pl.totalNetProfitRub, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-[8px] border border-border bg-surface overflow-hidden">
              <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Разрез по сотрудникам</div>
              <table className="w-full text-[12px] border-collapse">
                <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Сотрудник</th>
                    <th className="px-3 py-2 text-right">Операций</th>
                    <th className="px-3 py-2 text-right">Оборот RUB</th>
                    <th className="px-3 py-2 text-right">Чистая прибыль</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {data.byEmployee.map((em) => (
                    <tr key={em.id} className="hover:bg-hover">
                      <td className="px-3 py-2 font-medium">{em.name}</td>
                      <td className="px-3 py-2 text-right">{em.operationsCount}</td>
                      <td className="px-3 py-2 text-right">{formatRub(em.totalRub)}</td>
                      <td className={cn('px-3 py-2 text-right font-medium', Number(em.totalNetProfitRub) >= 0 ? 'text-success' : 'text-danger')}>
                        {formatRub(em.totalNetProfitRub, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

