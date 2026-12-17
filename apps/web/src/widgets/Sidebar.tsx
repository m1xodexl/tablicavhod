import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Wallet, Trash2,
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  Sun,
  Table2,
  Tags,
  Users,
} from '../shared/ui/icons';
import {
  EMPLOYEE_ROLE_LABELS,
  EmployeeRole,
  LostPaymentsResponseDto,
  ShiftDto,
} from '@processing/shared';
import { ApiError, api } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Brand, cn } from '../shared/ui/primitives';

export function Sidebar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const desktopCollapsed = useWorkspaceStore((s) => s.sidebarCollapsed);
  const [isNarrow, setIsNarrow] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const update = () => {
      setIsNarrow(media.matches);
      setMobileExpanded(false);
    };
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const collapsed = isNarrow ? !mobileExpanded : desktopCollapsed;
  const setCollapsed = useWorkspaceStore((s) => s.setSidebarCollapsed);
  const employeeName = useWorkspaceStore((s) => s.employeeName) ?? 'Сотрудник';
  const employeeRole = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const sessionToken = useWorkspaceStore((s) => s.sessionToken);
  const theme = useWorkspaceStore((s) => s.theme);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const setSession = useWorkspaceStore((s) => s.setSession);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const { data: currentShiftData } = useQuery({
    queryKey: ['shifts', 'current'],
    queryFn: () => api.get<ShiftDto | null>('/shifts/current'),
    enabled: Boolean(sessionToken) && employeeRole === EmployeeRole.EMPLOYEE,
  });
  const hasActiveShiftBlock =
    employeeRole === EmployeeRole.EMPLOYEE && Boolean(currentShiftData?.id);

  const { data: postShiftDeadline } = useQuery({
    queryKey: ['shifts', 'post-shift-deadline'],
    queryFn: () => api.get<{ autoLogoutAt: string | null }>('/shifts/post-shift-deadline'),
    enabled:
      Boolean(sessionToken) && employeeRole === EmployeeRole.EMPLOYEE && !currentShiftData?.id,
  });

  useEffect(() => {
    const iso = postShiftDeadline?.autoLogoutAt;
    if (!iso || !sessionToken || employeeRole !== EmployeeRole.EMPLOYEE || currentShiftData?.id) {
      return;
    }
    const delayMs = Math.max(0, new Date(iso).getTime() - Date.now());
    const timer = window.setTimeout(() => {
      void api
        .post('/employees/logout')
        .catch(() => undefined)
        .finally(() => {
          queryClient.clear();
          setSession(null, null, null, null);
          pushToast({
            title: 'Автоматический выход',
            description: 'Смена завершена более 30 минут назад',
            variant: 'default',
          });
          navigate('/select-employee');
        });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    postShiftDeadline?.autoLogoutAt,
    sessionToken,
    employeeRole,
    currentShiftData?.id,
    queryClient,
    setSession,
    pushToast,
    navigate,
  ]);

  const { data: lostData } = useQuery({
    queryKey: ['lost-payments', 'sidebar-count'],
    queryFn: () => api.get<LostPaymentsResponseDto>('/sheet-orders/lost-payments'),
    enabled: Boolean(sessionToken),
  });
  const lostCount = lostData?.summary.totalCount ?? 0;

  const { data: handoversData } = useQuery({
    queryKey: ['handovers', 'sidebar-count'],
    queryFn: () => api.get<{ totalCount: number }>('/sheet-orders/handovers'),
    enabled: Boolean(sessionToken),
  });
  const handoversCount = handoversData?.totalCount ?? 0;

  const initials = employeeName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

  type NavGroup = {
    label: string;
    items: Array<{
      to: string;
      label: string;
      icon: typeof LayoutDashboard;
      badge?: number;
      accentRed?: boolean;
    }>;
  };

  const navGroups: NavGroup[] =
    employeeRole === EmployeeRole.EMPLOYEE
      ? [
          {
            label: 'Работа',
            items: [
              { to: '/', label: 'Таблица смены', icon: Table2 },
              { to: '/handovers', label: 'Передачки', icon: ArrowRightLeft, badge: handoversCount },
              {
                to: '/lost-payments',
                label: 'Потеряшки',
                icon: AlertTriangle,
                badge: lostCount,
                accentRed: true,
              },
            ],
          },
        ]
      : employeeRole === EmployeeRole.TEAM_LEAD
        ? [
            {
              label: 'Команда',
              items: [
                { to: '/', label: 'Обзор', icon: LayoutDashboard },
                { to: '/sheet', label: 'Таблица заявок', icon: Table2 },
                { to: '/team-sheet', label: 'Заявки сотрудников', icon: Users },
                {
                  to: '/handovers',
                  label: 'Передачки',
                  icon: ArrowRightLeft,
                  badge: handoversCount,
                },
                {
                  to: '/lost-payments',
                  label: 'Потеряшки',
                  icon: AlertTriangle,
                  badge: lostCount,
                  accentRed: true,
                },
                { to: '/employees', label: 'Сотрудники', icon: Users },
              ],
            },
            {
              label: 'Финансы и отчёты',
              items: [
                { to: '/finance', label: 'Финансы', icon: BarChart3 },
                { to: '/dictionaries', label: 'Справочники и %', icon: Tags },
                { to: '/settings', label: 'Курсы и ставки', icon: Settings },
              ],
            },
          ]
        : [
            {
              label: 'Рабочее пространство',
              items: [
                { to: '/', label: 'Обзор', icon: LayoutDashboard },
                { to: '/sheet', label: 'Таблица заявок', icon: Table2 },
                {
                  to: '/handovers',
                  label: 'Передачки',
                  icon: ArrowRightLeft,
                  badge: handoversCount,
                },
                {
                  to: '/lost-payments',
                  label: 'Потеряшки',
                  icon: AlertTriangle,
                  badge: lostCount,
                  accentRed: true,
                },
              ],
            },
            {
              label: 'Справочники',
              items: [{ to: '/dictionaries', label: 'Справочники и %', icon: Tags }],
            },
            {
              label: 'Аналитика',
              items: [
                { to: '/finance', label: 'Финансы', icon: BarChart3 },
                { to: '/employees', label: 'Сотрудники и роли', icon: Users },
                { to: '/shift-reports', label: 'Отчёты по сменам', icon: FileSpreadsheet },
              ],
            },
            {
              label: 'Администрирование',
              items: [
                { to: '/audit', label: 'Журнал изменений', icon: ScrollText },
                { to: '/settings', label: 'Настройки и ставки', icon: Settings },
              ],
            },
          ];

  navGroups[0]!.items.push({ to: '/movements', label: 'Движения', icon: Wallet },
    { to: '/trash', label: 'Корзина', icon: Trash2 });
  if (employeeRole !== EmployeeRole.EMPLOYEE) {
    navGroups.find(group=>group.items.some(x=>x.to==='/finance'))?.items.unshift({to:'/query',label:'Query Вход',icon:Table2});
    navGroups.find(group=>group.items.some(x=>x.to==='/finance'))?.items.unshift({to:'/daily',label:'Итоги дня',icon:BarChart3});
  }

  useEffect(() => {
    if (!mobileExpanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileExpanded(false);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [mobileExpanded]);

  if (isNarrow && !mobileExpanded) {
    return (
      <button
        type="button"
        className="menu-trigger"
        aria-expanded={false}
        aria-label="Развернуть панель"
        onClick={() => setMobileExpanded(true)}
      >
        <span className="brand-mark">
          <Menu className="h-4 w-4" />
        </span>
      </button>
    );
  }

  return (
    <>
      {isNarrow && (
        <button
          className="scrim fixed inset-0 z-40"
          aria-label="Закрыть меню"
          onClick={() => setMobileExpanded(false)}
        />
      )}
      <aside
        style={{ width: collapsed ? 'var(--sidebar-collapsed-width)' : 'var(--sidebar-width)' }}
        className="navigation shrink-0 bg-sidebar border-r border-border flex flex-col justify-between transition-[width] duration-150 select-none"
      >
        <div className="flex flex-col min-h-0">
          <div className="nav-head shrink-0 px-3 flex items-center justify-between border-b border-border">
            {!collapsed && <Brand />}
            <button
              type="button"
              onClick={() =>
                isNarrow ? setMobileExpanded(!mobileExpanded) : setCollapsed(!collapsed)
              }
              aria-expanded={!collapsed}
              title={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
              aria-label={collapsed ? 'Развернуть панель' : 'Свернуть панель'}
              className="nav-collapse rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
            {navGroups.map((group) => (
              <div key={group.label}>
                {!collapsed && (
                  <div className="px-2 pb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-text-muted">
                    {group.label}
                  </div>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        onClick={() => {
                          if (isNarrow) setMobileExpanded(false);
                        }}
                        end={item.to === '/'}
                        aria-label={item.label}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          cn(
                            'nav-item flex items-center gap-3 rounded-md border px-2.5 text-[13px] transition-colors',
                            isActive
                              ? 'nav-current text-text-primary font-bold'
                              : 'border-transparent text-text-secondary hover:bg-hover hover:text-text-primary',
                          )
                        }
                      >
                        <Icon className={cn('h-4 w-4 shrink-0', item.accentRed && 'text-danger')} />
                        {!collapsed && (
                          <span
                            className={cn(
                              'truncate flex-1',
                              item.accentRed && 'text-danger font-semibold',
                            )}
                          >
                            {item.label}
                          </span>
                        )}
                        {!collapsed && typeof item.badge === 'number' && item.badge > 0 && (
                          <span className="ml-auto inline-flex items-center justify-center rounded-full bg-critical px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                            {item.badge}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        <div className="shrink-0 border-t border-border p-3 space-y-2">
          <div className={cn('flex items-center gap-2.5', collapsed && 'justify-center')}>
            <div className="avatar">{initials}</div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-text-primary truncate">
                  {employeeName}
                </div>
                <div className="text-[11px] text-text-muted truncate">
                  {EMPLOYEE_ROLE_LABELS[employeeRole]}
                </div>
              </div>
            )}
          </div>

          {!collapsed && (
            <div className="flex items-center justify-between gap-1 pt-1">
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="flex items-center gap-1.5 rounded-sm px-2 py-1 text-[11px] text-text-secondary hover:bg-hover hover:text-text-primary"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
                <span>{theme === 'dark' ? 'Светлая' : 'Тёмная'}</span>
              </button>
              <button
                type="button"
                title={hasActiveShiftBlock ? 'Сначала завершите текущую смену' : 'Выйти из профиля'}
                onClick={async () => {
                  try {
                    await api.post('/employees/logout');
                    queryClient.clear();
                    setSession(null, null, null, null);
                    navigate('/select-employee');
                  } catch (err) {
                    if (err instanceof ApiError && err.status !== 401) {
                      pushToast({
                        title:
                          hasActiveShiftBlock && err.status === 409
                            ? 'Выход недоступен'
                            : 'Не удалось выйти',
                        description: err.message,
                        variant: 'danger',
                      });
                      return;
                    }
                    queryClient.clear();
                    setSession(null, null, null, null);
                    navigate('/select-employee');
                  }
                }}
                className={cn(
                  'flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] transition-colors',
                  hasActiveShiftBlock
                    ? 'text-text-muted opacity-60 cursor-not-allowed'
                    : 'text-text-secondary hover:bg-hover hover:text-danger',
                )}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Выход</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
