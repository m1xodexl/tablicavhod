import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { EmployeeRole, SheetPaymentStatus, SheetShiftPeriod, ShiftStatus } from '@prisma/client';
import { calculatePaidTurnoverUsdt, parseCalendarDateBoundary } from '@processing/shared';
import {
  AuthenticatedContext,
  CurrentEmployee,
  Roles,
  RolesGuard,
  SessionGuard,
} from '../../common/auth-and-validation';
import { PrismaService } from '../../prisma/prisma.service';

interface SheetAggOrder {
  id: string;
  orderNumber: number;
  externalId: string | null;
  dailyDate: string;
  createdAt: Date;
  employeeId: string;
  employeeName: string;
  statusName: string | null;
  statusWorkflowName: string | null;
  statusColor: string | null;
  sourceName: string | null;
  rate: number;
  rubAmount: number;
  paidRub: number;
  usdtAmount: number;
  profitUsdt: number;
  profitRub: number;
  payments: Array<{
    merchantId: string | null;
    merchantName: string | null;
    rubAmount: number;
    effectiveUsdt: number;
    status: SheetPaymentStatus;
  }>;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private resolvePeriod(period: string, timezone: string, dateFrom?: string, dateTo?: string) {
    const now = new Date();
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
    // UTC here is only a calendar cursor, so moving a day also handles month and year boundaries.
    const calendar = new Date(localDate + 'T00:00:00Z');
    const boundary = (endOfDay: boolean) =>
      parseCalendarDateBoundary(calendar.toISOString().slice(0, 10), endOfDay, timezone);
    let start: Date | null;
    let end: Date | null = boundary(true);

    switch (period) {
      case 'all':
        return { start: null, end: null, prevStart: null, prevEnd: null };
      case 'today':
        start = boundary(false);
        break;
      case 'yesterday':
        calendar.setUTCDate(calendar.getUTCDate() - 1);
        start = boundary(false);
        end = boundary(true);
        break;
      case 'week':
        calendar.setUTCDate(calendar.getUTCDate() - (calendar.getUTCDay() + 6) % 7);
        start = boundary(false);
        break;
      case 'month':
        calendar.setUTCDate(1);
        start = boundary(false);
        break;
      case 'prev_month':
        calendar.setUTCDate(0);
        end = boundary(true);
        calendar.setUTCDate(1);
        start = boundary(false);
        break;
      case 'custom':
        start = dateFrom ? parseCalendarDateBoundary(dateFrom, false, timezone) : null;
        end = dateTo ? parseCalendarDateBoundary(dateTo, true, timezone) : null;
        break;
      default:
        start = new Date(now.getTime() - 30 * 86400_000);
        end = now;
    }

    if (start && end) {
      const spanMs = Math.max(86400_000, end.getTime() - start.getTime() + 1);
      const prevStart = new Date(start.getTime() - spanMs);
      const prevEnd = new Date(start.getTime() - 1);
      return { start, end, prevStart, prevEnd };
    }
    return { start, end, prevStart: null, prevEnd: null };
  }

  private summarizeSheetOrders(orders: SheetAggOrder[], filterMerchantId?: string) {
    let totalRub = 0;
    let totalUsdt = 0;
    let totalNetProfitRub = 0;
    let totalNetProfitUsdt = 0;

    for (const o of orders) {
      if (filterMerchantId) {
        const allMerchPayments = o.payments.filter((p) => Boolean(p.merchantId));
        const totalOrderEff = allMerchPayments.reduce((s, p) => s + p.effectiveUsdt, 0);
        const matching = o.payments.filter((p) => p.merchantId === filterMerchantId);
        const matchEff = matching.reduce((s, p) => s + p.effectiveUsdt, 0);
        const matchRub = matching.reduce((s, p) => s + p.rubAmount, 0);
        const ratio = totalOrderEff > 0 ? matchEff / totalOrderEff : 0;
        totalRub += matchRub;
        totalUsdt += calculatePaidTurnoverUsdt(matchRub, o.rate);
        totalNetProfitUsdt += o.profitUsdt * ratio;
        totalNetProfitRub += o.profitRub * ratio;
      } else {
        totalRub += o.paidRub;
        totalUsdt += calculatePaidTurnoverUsdt(o.paidRub, o.rate);
        totalNetProfitUsdt += o.profitUsdt;
        totalNetProfitRub += o.profitRub;
      }
    }

    const weightedBuyRate = totalUsdt > 0 ? totalRub / totalUsdt : 0;
    const weightedSpreadPercent = totalUsdt > 0 ? (totalNetProfitUsdt / totalUsdt) * 100 : 0;

    return {
      operationsCount: orders.length,
      totalRub: totalRub.toFixed(2),
      totalUsdt: totalUsdt.toFixed(4),
      totalGrossProfitRub: totalNetProfitRub.toFixed(2),
      totalPlatformFeeRub: '0.00',
      totalMerchantFeeRub: '0.00',
      totalAdditionalExpensesRub: '0.00',
      totalNetProfitRub: totalNetProfitRub.toFixed(2),
      totalNetProfitUsdt: totalNetProfitUsdt.toFixed(4),
      weightedBuyRate: weightedBuyRate.toFixed(4),
      weightedSellRate: weightedBuyRate.toFixed(4),
      weightedSpreadPercent: weightedSpreadPercent.toFixed(2),
    };
  }

  private mapRawOrders(rows: any[]): SheetAggOrder[] {
    return rows.map((r) => ({
      id: r.id,
      orderNumber: r.orderNumber,
      externalId: r.externalId ?? null,
      dailyDate: r.dailyDate,
      createdAt: r.createdAt,
      employeeId: r.employeeId,
      employeeName: r.employee?.displayName ?? '—',
      statusName: r.status?.name ?? null,
      statusWorkflowName: r.status?.workflowName ?? null,
      statusColor: r.status?.color ?? null,
      sourceName: r.source?.name ?? null,
      rate: Number(r.rate ?? 0),
      rubAmount: Number(r.rubAmount ?? 0),
      paidRub: Number(r.paidRub ?? 0),
      usdtAmount: Number(r.usdtAmount ?? 0),
      profitUsdt: Number(r.profitUsdt ?? 0),
      profitRub: Number(r.profitRub ?? 0),
      payments: (r.payments ?? []).map((p: any) => ({
        merchantId: p.merchantId ?? null,
        merchantName: p.merchant?.name ?? p.merchantName ?? null,
        rubAmount: Number(p.rubAmount ?? 0),
        effectiveUsdt: Number(p.effectiveUsdt ?? p.usdtAmount ?? 0),
        status: p.status,
      })),
    }));
  }

  async getDashboard(
    auth: AuthenticatedContext,
    params: {
      period?: string;
      dateFrom?: string;
      dateTo?: string;
      employeeId?: string;
      merchantId?: string;
      statusId?: string;
      sourceId?: string;
      shiftPeriod?: string;
    },
  ) {
    const canViewTeam =
      auth.role === EmployeeRole.TEAM_LEAD ||
      auth.role === EmployeeRole.ADMIN ||
      auth.role === EmployeeRole.TECH_ADMIN;
    const settings = await this.prisma.systemSettings.findFirst({ select: { timezone: true } });
    const timezone = settings?.timezone || 'Europe/Moscow';
    const { start, end, prevStart, prevEnd } = this.resolvePeriod(
      params.period ?? 'month',
      timezone,
      params.dateFrom,
      params.dateTo,
    );

    const sheetOrderFilter: any = {};
    if (!canViewTeam) sheetOrderFilter.employeeId = auth.employeeId;
    else if (params.employeeId) sheetOrderFilter.employeeId = params.employeeId;
    if (params.statusId) sheetOrderFilter.statusId = params.statusId;
    if (params.sourceId) sheetOrderFilter.sourceId = params.sourceId;
    if (params.shiftPeriod && Object.values(SheetShiftPeriod).includes(params.shiftPeriod as SheetShiftPeriod)) {
      sheetOrderFilter.shiftPeriod = params.shiftPeriod as SheetShiftPeriod;
    }
    if (params.merchantId) {
      sheetOrderFilter.payments = { some: { merchantId: params.merchantId } };
    }

    const periodFilter =
      start || end
        ? {
            createdAt: {
              ...(start ? { gte: start } : {}),
              ...(end ? { lte: end } : {}),
            },
          }
        : {};

    const prevPeriodFilter =
      prevStart && prevEnd
        ? { createdAt: { gte: prevStart, lte: prevEnd } }
        : null;

    const orderInclude = {
      employee: { select: { id: true, displayName: true } },
      status: { select: { id: true, workflowName: true, name: true, color: true } },
      source: { select: { id: true, name: true } },
      payments: {
        select: {
          merchantId: true,
          merchantName: true,
          rubAmount: true,
          effectiveUsdt: true,
          usdtAmount: true,
          status: true,
          merchant: { select: { name: true } },
        },
      },
    };

    const [rawOrders, rawPrevOrders, activeShiftsCount, rawRecentOrders, activeOrderMerchants] =
      await Promise.all([
        this.prisma.sheetOrder.findMany({
          where: { ...sheetOrderFilter, ...periodFilter },
          include: orderInclude,
          orderBy: { createdAt: 'asc' },
        }),
        prevPeriodFilter
          ? this.prisma.sheetOrder.findMany({
              where: { ...sheetOrderFilter, ...prevPeriodFilter },
              include: orderInclude,
            })
          : Promise.resolve([]),
        this.prisma.shift.count({
          where: { status: { in: [ShiftStatus.WORKING, ShiftStatus.ON_BREAK] } },
        }),
        this.prisma.sheetOrder.findMany({
          where: { ...sheetOrderFilter, ...periodFilter },
          include: orderInclude,
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.orderMerchantConfig.findMany({
          where: {
            isActive: true,
            ...(params.merchantId ? { id: params.merchantId } : {}),
          },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        }),
      ]);

    const orders = this.mapRawOrders(rawOrders);
    const prevOrders = this.mapRawOrders(rawPrevOrders);
    const recentOrders = this.mapRawOrders(rawRecentOrders);

    const summary = this.summarizeSheetOrders(orders, params.merchantId);
    const prevSummary = this.summarizeSheetOrders(prevOrders, params.merchantId);

    let releasedCount = 0;
    let unreleasedCount = 0;
    let handoverCount = 0;
    let paymentsCount = 0;
    let lostPaymentsCount = 0;

    const dailyMap = new Map<string, SheetAggOrder[]>();
    const employeeMap = new Map<string, { name: string; orders: SheetAggOrder[] }>();

    for (const o of orders) {
      const stLower = (o.statusWorkflowName ?? o.statusName ?? '').trim().toLowerCase();
      if (stLower === 'релиз') releasedCount += 1;
      else if (stLower.includes('передача')) handoverCount += 1;
      else if (stLower.includes('нерелиз')) unreleasedCount += 1;

      paymentsCount += o.payments.length;
      lostPaymentsCount += o.payments.filter((p) => p.status === SheetPaymentStatus.LOST).length;

      const day = o.dailyDate || o.createdAt.toISOString().slice(0, 10);
      dailyMap.set(day, [...(dailyMap.get(day) ?? []), o]);

      const eEntry = employeeMap.get(o.employeeId) ?? { name: o.employeeName, orders: [] };
      eEntry.orders.push(o);
      employeeMap.set(o.employeeId, eEntry);
    }

    const daily = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, list]) => {
        const a = this.summarizeSheetOrders(list, params.merchantId);
        return {
          date,
          rub: Number(a.totalRub),
          netProfitRub: Number(a.totalNetProfitRub),
          usdt: Number(a.totalUsdt),
          netProfitUsdt: Number(a.totalNetProfitUsdt),
          spreadPercent: Number(a.weightedSpreadPercent),
          count: a.operationsCount,
        };
      });

    // Площадки / мерчи из справочника администратора (OrderMerchantConfig) + реальные платежи SheetOrder
    const orderMerchantAgg = new Map<
      string,
      {
        id: string;
        name: string;
        groupName: string | null;
        color: string | null;
        sortOrder: number;
        operationsCount: number;
        totalRub: number;
        totalUsdt: number;
        totalNetProfitRub: number;
        totalNetProfitUsdt: number;
      }
    >();

    for (const m of activeOrderMerchants) {
      orderMerchantAgg.set(m.id, {
        id: m.id,
        name: m.name,
        groupName: m.groupName ?? null,
        color: m.color ?? null,
        sortOrder: m.sortOrder,
        operationsCount: 0,
        totalRub: 0,
        totalUsdt: 0,
        totalNetProfitRub: 0,
        totalNetProfitUsdt: 0,
      });
    }

    for (const order of orders) {
      const pricedPayments = order.payments.filter((p) => Boolean(p.merchantId));
      const totalEffForOrder = pricedPayments.reduce((acc, p) => acc + p.effectiveUsdt, 0);

      for (const p of pricedPayments) {
        if (!p.merchantId) continue;
        if (params.merchantId && p.merchantId !== params.merchantId) continue;
        const entry = orderMerchantAgg.get(p.merchantId);
        if (!entry) continue;
        const ratio = totalEffForOrder > 0 ? p.effectiveUsdt / totalEffForOrder : 0;
        entry.operationsCount += 1;
        entry.totalRub += p.rubAmount;
        entry.totalUsdt += p.effectiveUsdt;
        entry.totalNetProfitUsdt += order.profitUsdt * ratio;
        entry.totalNetProfitRub += order.profitRub * ratio;
      }
    }

    const byMerchant = Array.from(orderMerchantAgg.values())
      .sort((a, b) => {
        if (b.totalUsdt !== a.totalUsdt) return b.totalUsdt - a.totalUsdt;
        if (b.operationsCount !== a.operationsCount) return b.operationsCount - a.operationsCount;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name, 'ru');
      })
      .map((m) => ({
        id: m.id,
        name: m.name,
        groupName: m.groupName,
        color: m.color,
        operationsCount: m.operationsCount,
        totalRub: m.totalRub.toFixed(2),
        totalUsdt: m.totalUsdt.toFixed(4),
        totalGrossProfitRub: m.totalNetProfitRub.toFixed(2),
        totalPlatformFeeRub: '0.00',
        totalMerchantFeeRub: '0.00',
        totalAdditionalExpensesRub: '0.00',
        totalNetProfitRub: m.totalNetProfitRub.toFixed(2),
        totalNetProfitUsdt: m.totalNetProfitUsdt.toFixed(4),
        weightedBuyRate: '0.0000',
        weightedSellRate: '0.0000',
        weightedSpreadPercent:
          m.totalUsdt > 0 ? ((m.totalNetProfitUsdt / m.totalUsdt) * 100).toFixed(2) : '0.00',
      }));

    // Группировка по укрупнённой группе СПР (byPlatform для совместимости с графиками/таблицами)
    const groupMap = new Map<string, { name: string; ops: typeof byMerchant }>();
    for (const m of byMerchant) {
      const grp = m.groupName?.trim() || m.name;
      const g = groupMap.get(grp) ?? { name: grp, ops: [] };
      g.ops.push(m);
      groupMap.set(grp, g);
    }
    const byPlatform = Array.from(groupMap.entries())
      .map(([name, g]) => {
        const operationsCount = g.ops.reduce((s, x) => s + x.operationsCount, 0);
        const totalRub = g.ops.reduce((s, x) => s + Number(x.totalRub), 0);
        const totalUsdt = g.ops.reduce((s, x) => s + Number(x.totalUsdt), 0);
        const totalNetProfitRub = g.ops.reduce((s, x) => s + Number(x.totalNetProfitRub), 0);
        const totalNetProfitUsdt = g.ops.reduce((s, x) => s + Number(x.totalNetProfitUsdt), 0);
        return {
          id: name,
          name,
          operationsCount,
          totalRub: totalRub.toFixed(2),
          totalUsdt: totalUsdt.toFixed(4),
          totalGrossProfitRub: totalNetProfitRub.toFixed(2),
          totalPlatformFeeRub: '0.00',
          totalMerchantFeeRub: '0.00',
          totalAdditionalExpensesRub: '0.00',
          totalNetProfitRub: totalNetProfitRub.toFixed(2),
          totalNetProfitUsdt: totalNetProfitUsdt.toFixed(4),
          weightedBuyRate: '0.0000',
          weightedSellRate: '0.0000',
          weightedSpreadPercent:
            totalUsdt > 0 ? ((totalNetProfitUsdt / totalUsdt) * 100).toFixed(2) : '0.00',
        };
      })
      .sort((a, b) => Number(b.totalUsdt) - Number(a.totalUsdt));

    const byEmployee = Array.from(employeeMap.entries()).map(([id, v]) => ({
      id,
      name: v.name,
      ...this.summarizeSheetOrders(v.orders, params.merchantId),
    }));

    return {
      summary,
      prevSummary,
      operational: {
        activeShiftsCount,
        ordersCount: orders.length,
        releasedCount,
        unreleasedCount,
        handoverCount,
        paymentsCount,
        lostPaymentsCount,
      },
      daily,
      byMerchant,
      byPlatform,
      byEmployee,
      recentOperations: recentOrders.map((o) => {
        const merchantNames = Array.from(
          new Set(
            o.payments
              .map((p) => p.merchantName?.trim())
              .filter((n): n is string => Boolean(n)),
          ),
        );
        const orderUsdt = o.payments.reduce((s, p) => s + p.effectiveUsdt, 0) || o.usdtAmount;
        return {
          id: o.id,
          publicId: o.externalId ? `#${o.orderNumber} (${o.externalId})` : `#${o.orderNumber}`,
          employeeName: o.employeeName,
          platformName: o.sourceName ?? '—',
          merchantName: merchantNames.length > 0 ? merchantNames.join(', ') : '—',
          rubAmount: (o.paidRub || o.rubAmount).toFixed(2),
          usdtAmount: orderUsdt.toFixed(4),
          netProfitRub: o.profitRub.toFixed(2),
          netProfitUsdt: o.profitUsdt.toFixed(4),
          spreadPercent: orderUsdt > 0 ? ((o.profitUsdt / orderUsdt) * 100).toFixed(2) : '0.00',
          status: o.statusName ?? 'Без статуса',
          statusColor: o.statusColor,
          createdAt: o.createdAt.toISOString(),
        };
      }),
    };
  }
}

@ApiTags('analytics')
@UseGuards(SessionGuard, RolesGuard)
@Roles(EmployeeRole.TEAM_LEAD, EmployeeRole.ADMIN)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('dashboard')
  dashboard(
    @CurrentEmployee() auth: AuthenticatedContext,
    @Query('period') period = 'month',
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('employeeId') employeeId?: string,
    @Query('merchantId') merchantId?: string,
    @Query('statusId') statusId?: string,
    @Query('sourceId') sourceId?: string,
    @Query('shiftPeriod') shiftPeriod?: string,
  ) {
    return this.analytics.getDashboard(auth, {
      period,
      dateFrom,
      dateTo,
      employeeId,
      merchantId,
      statusId,
      sourceId,
      shiftPeriod,
    });
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
