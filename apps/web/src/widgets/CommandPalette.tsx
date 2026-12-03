import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { EmployeeRole } from '@processing/shared';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Input, Modal } from '../shared/ui/primitives';

const QUICK_ROUTES = [
  { label: 'Обзор', path: '/' },
  { label: 'Таблица заявок', path: '/sheet' },
  { label: 'Заявки сотрудников', path: '/team-sheet' },
  { label: 'Передачки', path: '/handovers' },
  { label: 'Потеряшки', path: '/lost-payments' },
  { label: 'Финансы', path: '/finance' },
  { label: 'Справочники', path: '/dictionaries' },
  { label: 'Сотрудники', path: '/employees' },
  { label: 'Отчёты по сменам', path: '/shift-reports' },
  { label: 'Журнал изменений', path: '/audit' },
  { label: 'Настройки', path: '/settings' },
];

export function CommandPalette() {
  const navigate = useNavigate();
  const open = useWorkspaceStore((s) => s.commandPaletteOpen);
  const setOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const role = useWorkspaceStore((s) => s.employeeRole);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const filteredRoutes = QUICK_ROUTES.filter((route) =>
    (route.path !== '/team-sheet' || role === EmployeeRole.TEAM_LEAD) &&
    (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN || !['/shift-reports', '/audit'].includes(route.path)) &&
    route.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <Modal open={open} onOpenChange={setOpen} title="Быстрый переход" maxWidth="max-w-xl">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Найти раздел..." className="pl-9" autoFocus />
        </div>
        <div className="max-h-[320px] overflow-y-auto rounded-[6px] border border-border p-1.5">
          {filteredRoutes.length === 0 ? (
            <div className="px-2.5 py-3 text-[12px] text-text-muted">Разделы не найдены</div>
          ) : filteredRoutes.map((route) => (
            <button key={route.path} type="button" onClick={() => { setOpen(false); navigate(route.path); }}
              className="w-full rounded-[4px] px-2.5 py-2 text-left text-[13px] text-text-primary hover:bg-hover">
              {route.label}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
