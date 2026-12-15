import { Ruble, Profit, Wallet, Percent, Coins } from '../shared/ui/icons';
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

  // Some dashboard versions omit these optional financial fields.
  const optionalRub = (amount?: string | null, signed = false) =>
    amount != null && Number.isFinite(Number(amount)) ? formatRub(amount, signed) : '—';

  const pctDelta = (curr: string, prev: string) => {
    const c = Number(curr);
    const pr = Number(prev);
    if (!pr) return null;
    const d = ((c - pr) / Math.abs(pr)) * 100;
    return `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`;
  };

  return (
    <div className="page-scroll flex-1 overflow-y-auto p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h2 className="text-[17px] font-extrabold text-text-primary">Финансовая аналитика</h2>
          <p className="text-[12px] text-text-secondary">
            Сравнение с предыдущим периодом, спред, рентабельность и разрезы по платёжным площадкам
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-border bg-surface p-0.5 text-[12px]">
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
                'rounded-sm px-2.5 py-1',
                period === x.id ? 'tab-active font-bold text-text-primary' : 'text-text-muted',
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
          <div className="metric-grid grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 tabular-nums">
            <div className="metric">
              <Ruble className="metric-icon text-accent" />
              <div className="text-[11px] uppercase text-text-muted">Оборот RUB</div>
              <div className="mt-1 text-[16px] font-semibold">{formatRub(s.totalRub)}</div>
              <div className="text-[11px] text-text-secondary">Пред. период: {pctDelta(s.totalRub, p.totalRub) ?? '—'}</div>
            </div>
            <div className="metric">
              <Profit className="metric-icon text-success" />
              <div className="text-[11px] uppercase text-text-muted">Чистая прибыль</div>
              <div className={cn('mt-1 text-[16px] font-semibold', Number(s.totalNetProfitRub) >= 0 ? 'text-success' : 'text-danger')}>
                {formatRub(s.totalNetProfitRub, true)}
              </div>
              <div className="text-[11px] text-text-secondary">Пред. период: {pctDelta(s.totalNetProfitRub, p.totalNetProfitRub) ?? '—'}</div>
            </div>
            <div className="metric">
              <Wallet className="metric-icon text-warning" />
              <div className="text-[11px] uppercase text-text-muted">Комиссии / Расходы</div>
              <div className="mt-1 text-[15px] font-semibold">{optionalRub(s.totalFeesRub)}</div>
              <div className="text-[11px] text-text-muted">Доп. расходы: {optionalRub(s.totalExpensesRub)}</div>
            </div>
            <div className="metric">
              <Percent className="metric-icon text-magenta" />
              <div className="text-[11px] uppercase text-text-muted">Ср. спред / Маржа</div>
              <div className="mt-1 text-[16px] font-semibold">{Number(s.weightedSpreadPercent).toFixed(2)}%</div>
              <div className="text-[11px] text-text-muted">Рентабельность: {s.netMarginPercent != null && Number.isFinite(Number(s.netMarginPercent)) ? Number(s.netMarginPercent).toFixed(2) + '%' : '—'}</div>
            </div>
            <div className="metric">
              <Coins className="metric-icon text-accent" />
              <div className="text-[11px] uppercase text-text-muted">Ср. прибыль / оп.</div>
              <div className="mt-1 text-[16px] font-semibold">{optionalRub(s.avgNetProfitRub, true)}</div>
              <div className="text-[11px] text-text-muted">Операций: {s.operationsCount}</div>
            </div>
          </div>

          {data.daily.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface">
              <EmptyState title="Недостаточно данных за выбранный период" />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface p-4">
                <div className="chart-heading font-extrabold text-text-primary mb-3">Динамика чистой прибыли RUB</div>
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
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

              <div className="min-w-0 overflow-hidden rounded-lg border border-border bg-surface p-4">
                <div className="chart-heading font-extrabold text-text-primary mb-3">Чистая прибыль по платёжным площадкам</div>
                <div style={{ height: Math.max(220, data.byMerchant.filter((item) => item.operationsCount > 0).length * 28) }}>
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart
                      layout="vertical"
                      data={(data.byMerchant.some((m) => m.operationsCount > 0)
                        ? data.byMerchant.filter((m) => m.operationsCount > 0)
                        : data.byMerchant.slice(0, 8)
                      ).map((m) => ({ name: m.name, profit: Number(m.totalNetProfitRub) }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" interval={0} width={110} tick={{ fill: 'var(--text-secondary)', fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: 'var(--elevated)', borderColor: 'var(--border)', fontSize: '12px' }} />
                      <Bar dataKey="profit" name="Чистая прибыль RUB" fill="var(--brand)" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Platform & Employee tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-border bg-surface overflow-x-auto">
              <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Разрез по площадкам</div>
              <table className="data-grid w-full text-[12px] border-collapse">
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
                      <td className="px-3 py-2 text-right">{optionalRub(pl.totalFeesRub)}</td>
                      <td className={cn('px-3 py-2 text-right font-medium', Number(pl.totalNetProfitRub) >= 0 ? 'text-success' : 'text-danger')}>
                        {formatRub(pl.totalNetProfitRub, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg border border-border bg-surface overflow-x-auto">
              <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Разрез по сотрудникам</div>
              <table className="data-grid w-full text-[12px] border-collapse">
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

