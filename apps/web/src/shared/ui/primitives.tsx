import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, Inbox, Rotate, X } from './icons';
import { useWorkspaceStore } from '../store/workspaceStore';

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark">
        <Rotate className="h-[55%] w-[55%]" />
      </span>
      Таблица Входа
    </span>
  );
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', className, children, ...props }, ref) => {
    const base =
      'inline-flex items-center justify-center gap-1.5 ui-button font-bold rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap';
    const sizes = size === 'sm' ? 'h-8 px-3 text-[12px]' : 'h-9 px-4 text-[13px]';
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary: 'brand-fill text-white',
      secondary: 'bg-accent/10 text-accent border border-border hover:bg-hover',
      ghost: 'text-text-secondary hover:text-text-primary hover:bg-hover',
      danger: 'bg-[var(--danger-muted)] text-danger border border-danger/30 hover:bg-danger/20',
      success:
        'bg-[var(--success-muted)] text-success border border-success/30 hover:bg-success/20',
    };
    return (
      <button ref={ref} className={cn(base, sizes, variants[variant], className)} {...props}>
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-9 w-full rounded-md border border-border bg-bg px-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export function CopyButton({ value, label, title, quiet }: { value: string; label?: string; title?: string; quiet?: boolean }) {
  const [copied, setCopied] = useState(false);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const reset = React.useRef<number>();
  React.useEffect(() => () => window.clearTimeout(reset.current), []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (!quiet) pushToast({ title: 'Скопировано', description: value, variant: 'default' });
      window.clearTimeout(reset.current);
      reset.current = window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
      pushToast({
        title: 'Не удалось скопировать',
        description: 'Проверьте доступ браузера к буферу обмена.',
        variant: 'danger',
      });
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={title ?? `Скопировать: ${value}`}
      aria-label={copied ? 'Скопировано' : title ?? label ?? `Скопировать ${value}`}
      className="inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-text-muted hover:bg-hover hover:text-text-primary transition-colors"
    >
      {label && <span className="text-[12px] text-text-secondary">{label}</span>}
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className={cn(
            'dialog-panel fixed left-1/2 top-1/2 z-50 w-[94vw] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-surface p-5 shadow-xl focus:outline-none',
            maxWidth,
          )}
        >
          <div className="-mx-5 -mt-5 flex items-start justify-between gap-4 border-b border-border bg-elevated px-5 py-4">
            <div>
              <Dialog.Title className="text-[15px] font-semibold text-text-primary">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-0.5 text-[12px] text-text-secondary">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                aria-label="Закрыть"
                className="rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>
          <div className="mt-4">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <Inbox className="mb-3 h-7 w-7 text-accent" />
      <div className="text-[14px] font-bold text-text-primary">{title}</div>
      {description && (
        <div className="mt-1 max-w-md text-[12px] text-text-muted">{description}</div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ToastContainer() {
  const toasts = useWorkspaceStore((s) => s.toasts);
  const dismissToast = useWorkspaceStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;

  const borderMap = {
    default: 'border-accent/50',
    success: 'border-success/50',
    warning: 'border-warning/50',
    danger: 'border-danger/60',
  };

  return (
    <div
      role="status"
      className="toast-stack fixed top-16 right-4 z-[60] flex flex-col gap-2 w-[360px] max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex items-start justify-between gap-2.5 rounded-md border bg-elevated px-3.5 py-2.5 shadow-xl',
            borderMap[t.variant],
          )}
        >
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-text-primary">{t.title}</div>
            {t.description && (
              <div className="mt-0.5 text-[12px] leading-snug text-text-secondary break-words">
                {t.description}
              </div>
            )}
          </div>
          <button
            onClick={() => dismissToast(t.id)}
            aria-label="Закрыть уведомление"
            className="shrink-0 rounded-sm p-0.5 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
