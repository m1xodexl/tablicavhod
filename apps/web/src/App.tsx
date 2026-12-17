import { lazy, Suspense, useEffect, useState, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRightLeft, X } from './shared/ui/icons';
import { EmployeeRole, SheetOrderDto, LostPaymentsResponseDto, ShiftDto } from '@processing/shared';
import { api, serverNow } from './shared/api/client';
import { useWorkspaceStore } from './shared/store/workspaceStore';
import { ToastContainer } from './shared/ui/primitives';
import { CommandPalette } from './widgets/CommandPalette';
import { Header } from './widgets/Header';
import { Sidebar } from './widgets/Sidebar';
const EmployeeSelectPage = lazy(() => import('./pages/EmployeeSelectPage').then((m) => ({ default: m.EmployeeSelectPage })));
const OverviewPage = lazy(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const SheetWorkspacePage = lazy(() => import('./pages/SheetWorkspacePage').then((m) => ({ default: m.SheetWorkspacePage })));
const LostPaymentsPage = lazy(() => import('./pages/LostPaymentsPage').then((m) => ({ default: m.LostPaymentsPage })));
const HandoversPage = lazy(() => import('./pages/HandoversPage').then((m) => ({ default: m.HandoversPage })));
const DictionariesPage = lazy(() => import('./pages/DictionariesPage').then((m) => ({ default: m.DictionariesPage })));
const FinanceAnalyticsPage = lazy(() => import('./pages/FinanceAndReportsPages').then((m) => ({ default: m.FinanceAnalyticsPage })));
const EmployeesPage = lazy(() => import('./pages/TeamAndSystemPages').then((m) => ({ default: m.EmployeesPage })));
const SettingsPage = lazy(() => import('./pages/TeamAndSystemPages').then((m) => ({ default: m.SettingsPage })));
const AuditPage = lazy(() => import('./pages/TeamAndSystemPages').then((m) => ({ default: m.AuditPage })));
const ShiftReportsPage = lazy(() => import('./pages/ShiftReportsPage').then((m) => ({ default: m.ShiftReportsPage })));

const MovementsPage = lazy(() => import('./pages/WorkToolsPages').then(m=>({default:m.MovementsPage})));
const TrashPage = lazy(() => import('./pages/WorkToolsPages').then(m=>({default:m.TrashPage})));
const OrderQueryPage = lazy(() => import('./pages/OrderQueryPage'));
const DailyPage = lazy(() => import('./pages/WorkToolsPages').then(m=>({default:m.DailyPage})));

function PageLoading() {
  return <div role="status" className="flex min-h-[180px] items-center justify-center gap-2 text-[13px] text-text-secondary"><span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-accent" />Загрузка раздела...</div>;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function WorkspaceShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const sessionToken = useWorkspaceStore((s) => s.sessionToken);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const isEmployee = role === EmployeeRole.EMPLOYEE;
  const isAdmin = (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN);
  const employeeId = useWorkspaceStore((s) => s.employeeId);
  const [hiddenLost, setHiddenLost] = useState<string[]>([]);

  const { data: currentShift = null } = useQuery({
    queryKey: ['shifts', 'current'],
    queryFn: () => api.get<ShiftDto | null>('/shifts/current'),
    enabled: Boolean(sessionToken),
    refetchOnWindowFocus: 'always',
  });
  const shift = currentShift;

  const { data: lostBannerData } = useQuery({
    queryKey: ['lost-payments', 'shift-banner'],
    queryFn: () => api.get<LostPaymentsResponseDto>('/sheet-orders/lost-payments'),
    enabled: Boolean(sessionToken && (shift || isAdmin)),
  });
  const lostStorageKey = `pw-hidden-lost:${employeeId ?? ''}:${shift?.id ?? ''}`;
  useEffect(() => {
    const read = () => { try { setHiddenLost(JSON.parse(localStorage.getItem(lostStorageKey) ?? '[]')); } catch { setHiddenLost([]); } };
    read();
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, [lostStorageKey]);
  const shiftLostCount = shift || isAdmin ? (lostBannerData?.items.filter((p) => !hiddenLost.includes(p.id)).length ?? 0) : 0;
  useEffect(() => {
    if (!lostBannerData) return;
    const currentIds = new Set(lostBannerData.items.map((p) => p.id));
    setHiddenLost((previous) => {
      const next = previous.filter((id) => currentIds.has(id));
      if (next.length !== previous.length) localStorage.setItem(lostStorageKey, JSON.stringify(next));
      return next.length === previous.length ? previous : next;
    });
  }, [lostBannerData, lostStorageKey]);

  const { data: handoversBannerData } = useQuery({
    queryKey: ['handovers', 'shift-banner', employeeId],
    refetchInterval: 30000,
    queryFn: () => api.get<{ totalCount: number; items: SheetOrderDto[] }>('/sheet-orders/handovers'),
    enabled: Boolean(sessionToken),
  });
  const handoversBannerCount = handoversBannerData?.totalCount ?? 0;

  const previousQueue = useRef<{owner: string|null; ids: Set<string>}>();
  useEffect(() => {
    if (!handoversBannerData || !employeeId) return;
    const queue = handoversBannerData.items.filter(x=>!x.alreadyHandled && x.employeeId!==employeeId && x.handoverFromEmployeeId!==employeeId && (!x.handoverTargetEmployeeId || x.handoverTargetEmployeeId===employeeId));
    const key = (x:SheetOrderDto)=>[x.id,x.handoverInitiatedAt,x.handoverTargetEmployeeId].join('/');
    const prev = previousQueue.current;
    previousQueue.current = {owner:employeeId, ids:new Set(queue.map(key))};
    if (!prev || prev.owner!==employeeId) return;
    const added = queue.filter(x=>!prev.ids.has(key(x)));
    if (added.length) useWorkspaceStore.getState().pushToast({
      title:added.length===1?'Новая передачка':'Новых передачек — '+added.length,
      description:added.length===1?'Заявка №'+added[0]!.orderNumber+' · '+Number(added[0]!.remainingRub).toLocaleString('ru-RU')+' ₽':'Откройте раздел «Передачки»',
      variant:'default',
    });
  },[handoversBannerData,employeeId]);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  useEffect(() => {
    if (isAdmin || !currentShift) {
      setElapsedSeconds(0);
      return;
    }
    const update = () => {
      setElapsedSeconds(
        Math.max(0, Math.floor((serverNow() - new Date(currentShift.startedAt).getTime()) / 1000)),
      );
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [currentShift, isAdmin]);

  // Синхронизация изменений заявок и потеряшек в реальном времени через заголовок x-session-token (без токена в URL)
  useEffect(() => {
    if (!sessionToken) return;
    const setSyncConnected = useWorkspaceStore.getState().setSyncConnected;
    let cancelled = false;
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = false;

    const connect = async () => {
      if (cancelled) return;
      controller = new AbortController();
      try {
        const res = await fetch('/api/v1/sheet-orders/events', {
          headers: { 'x-session-token': sessionToken, Accept: 'text/event-stream' },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          setSyncConnected(false);
          if (!cancelled) reconnectTimer = setTimeout(connect, 3000);
          return;
        }
        setSyncConnected(true);
        if (hasConnectedOnce) {
          // После переподключения подтягиваем изменения, произошедшие за время разрыва связи
          void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
          void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
          void queryClient.invalidateQueries({ queryKey: ['handovers'] });
        }
        hasConnectedOnce = true;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            if (frame.includes('data:')) {
              void queryClient.invalidateQueries({ queryKey: ['shifts'] });
              void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
              void queryClient.invalidateQueries({ queryKey: ['lost-payments'] });
              void queryClient.invalidateQueries({ queryKey: ['handovers'] });
            }
          }
        }
      } catch {
        // ignore abort or network error, handle reconnect below
      }
      setSyncConnected(false);
      if (!cancelled) {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      setSyncConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      controller?.abort();
    };
  }, [sessionToken]);

  if (!sessionToken) {
    return <Navigate to="/select-employee" replace />;
  }

  const pageTitles: Record<string, string> = {
    '/': isEmployee ? 'Моя смена — Таблица заявок' : 'Обзор',
    '/movements': 'Движения',
    '/trash': 'Корзина',
    '/query': 'Query Вход',
    '/daily': 'Итоги дня',
    '/sheet': 'Таблица заявок',
    '/team-sheet': 'Заявки сотрудников',
    '/lost-payments': 'Потеряшки',
    '/handovers': 'Передачки',
    '/dictionaries': 'Справочники и проценты',
    '/finance': 'Финансы',
    '/employees': 'Сотрудники и роли',
    '/shift-reports': 'Отчёты по сменам',
    '/audit': 'Журнал изменений',
    '/settings': 'Настройки и ставки',
  };

  const title = pageTitles[location.pathname] ?? 'Таблица Входа';

  return (
    <div className="h-dvh w-screen overflow-hidden flex bg-bg text-text-primary">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <Header title={title} shift={shift} elapsedSeconds={elapsedSeconds} />
        <div className="workspace-notices">
          {(shift || isAdmin) && shiftLostCount > 0 && location.pathname !== '/lost-payments' && (
            <div className="notice text-danger" role="status">
              <button type="button" onClick={() => navigate('/lost-payments')}>
                <AlertTriangle className="h-4 w-4" />
                Потеряшки · {shiftLostCount}
              </button>
              <button type="button" aria-label="Скрыть уведомление о потеряшках" onClick={() => { const ids = lostBannerData?.items.map((p) => p.id) ?? []; localStorage.setItem(lostStorageKey, JSON.stringify(ids)); setHiddenLost(ids); }}>
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          {handoversBannerCount > 0 && location.pathname !== '/handovers' && (
            <div className="notice text-accent" role="status">
              <button type="button" onClick={() => navigate('/handovers')}>
                <ArrowRightLeft className="h-4 w-4" />
                Передачки · {handoversBannerCount}
              </button>
            </div>
          )}
        </div>
        <Suspense fallback={<PageLoading />}><Routes>
          <Route
            path="/"
            element={isEmployee ? <SheetWorkspacePage key={shift?.id ?? 'idle'} shift={shift} /> : <OverviewPage />}
          />
          <Route path="/movements" element={<MovementsPage key={shift?.id ?? 'idle'} shift={shift} />} />
          <Route path="/trash" element={<TrashPage />} />
          {!isEmployee && <Route path="/query" element={<OrderQueryPage />} />}
          {!isEmployee && <Route path="/daily" element={<DailyPage />} />}
          <Route path="/lost-payments"  element={<LostPaymentsPage />} />
          <Route path="/handovers" element={<HandoversPage shift={shift} />} />

          {/* Management routes (blocked for Employee) */}
          {!isEmployee && (
            <>
              <Route path="/sheet" element={<SheetWorkspacePage key={shift?.id ?? 'sheet'} shift={shift} ownOrders={role === EmployeeRole.TEAM_LEAD} />} />
              {role === EmployeeRole.TEAM_LEAD && (
                <Route path="/team-sheet" element={<SheetWorkspacePage key="team-sheet" shift={shift} teamOrders />} />
              )}
              <Route path="/dictionaries" element={<DictionariesPage />} />
              <Route path="/finance" element={<FinanceAnalyticsPage />} />
              <Route path="/employees" element={<EmployeesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </>
          )}

          {/* Admin-only routes */}
          {isAdmin && (
            <>
              <Route path="/shift-reports" element={<ShiftReportsPage />} />
              <Route path="/audit" element={<AuditPage />} />
            </>
          )}

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes></Suspense>
      </div>
      {!isEmployee && <CommandPalette />}
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<PageLoading />}><Routes>
          <Route path="/select-employee" element={<EmployeeSelectPage />} />
          <Route path="/*" element={<WorkspaceShell />} />
        </Routes></Suspense>
        <ToastContainer />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
