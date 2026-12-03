import { create } from 'zustand';
import { EmployeeRole } from '@processing/shared';
import { getStoredSessionToken, setStoredSessionToken } from '../api/client';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'default' | 'success' | 'warning' | 'danger';
}

interface WorkspaceState {
  sessionToken: string | null;
  employeeId: string | null;
  employeeName: string | null;
  employeeRole: EmployeeRole | null;
  sidebarCollapsed: boolean;
  theme: 'dark' | 'light';
  commandPaletteOpen: boolean;
  syncConnected: boolean;
  toasts: ToastItem[];
  setSession: (
    token: string | null,
    employeeId: string | null,
    employeeName: string | null,
    role?: EmployeeRole | null,
  ) => void;
  setSidebarCollapsed: (v: boolean) => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setCommandPaletteOpen: (v: boolean) => void;
  setSyncConnected: (v: boolean) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const initialTheme = (localStorage.getItem('pw_theme') as 'dark' | 'light') || 'dark';
document.documentElement.setAttribute('data-theme', initialTheme);

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  sessionToken: getStoredSessionToken(),
  employeeId: localStorage.getItem('pw_employee_id'),
  employeeName: localStorage.getItem('pw_employee_name'),
  employeeRole: (localStorage.getItem('pw_employee_role') as EmployeeRole) || null,
  sidebarCollapsed: localStorage.getItem('pw_sidebar_collapsed') === 'true',
  theme: initialTheme,
  commandPaletteOpen: false,
  syncConnected: false,
  toasts: [],

  setSession: (token, employeeId, employeeName, role = null) => {
    setStoredSessionToken(token);
    if (employeeId) localStorage.setItem('pw_employee_id', employeeId);
    else localStorage.removeItem('pw_employee_id');
    if (employeeName) localStorage.setItem('pw_employee_name', employeeName);
    else localStorage.removeItem('pw_employee_name');
    if (role) localStorage.setItem('pw_employee_role', role);
    else localStorage.removeItem('pw_employee_role');
    set({ sessionToken: token, employeeId, employeeName, employeeRole: role });
  },

  setSidebarCollapsed: (v) => {
    localStorage.setItem('pw_sidebar_collapsed', String(v));
    set({ sidebarCollapsed: v });
  },

  setTheme: (theme) => {
    localStorage.setItem('pw_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    set({ theme });
  },

  setCommandPaletteOpen: (v) => set({ commandPaletteOpen: v }),
  setSyncConnected: (v) => set({ syncConnected: v }),

  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-4), { ...toast, id }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4000);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
