import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, X } from 'lucide-react';
import { useWorkspaceStore } from '../store/workspaceStore';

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
      'inline-flex items-center justify-center gap-1.5 font-medium rounded-[6px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-45 disabled:pointer-events-none select-none whitespace-nowrap';
    const sizes = size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-[34px] px-3 text-[13px]';
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary: 'bg-accent text-white hover:opacity-90',
      secondary: 'bg-elevated text-text-primary border border-border hover:bg-hover',
      ghost: 'text-text-secondary hover:text-text-primary hover:bg-hover',
      danger: 'bg-[var(--danger-muted)] text-danger border border-danger/30 hover:bg-danger/20',
      success: 'bg-[var(--success-muted)] text-success border border-success/30 hover:bg-success/20',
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
      'h-[34px] w-full rounded-[6px] border border-border bg-surface px-2.5 text-[13px] text-text-primary placeholder:text-text-muted focus:border-accent focus:outline-none',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(value);
    setCopied(true);
    pushToast({ title: 'Скопировано', description: value, variant: 'default' });
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Скопировать: ${value}`}
      aria-label={`Скопировать ${value}`}
      className="inline-flex items-center gap-1 rounded-[4px] px-1 py-0.5 text-text-muted hover:bg-hover hover:text-text-primary transition-colors"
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
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[94vw] -translate-x-1/2 -translate-y-1/2 rounded-[8px] border border-border bg-surface p-5 shadow-xl focus:outline-none',
            maxWidth,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border pb-3">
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
                className="rounded-[4px] p-1 text-text-muted hover:bg-hover hover:text-text-primary"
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
      <div className="text-[14px] font-medium text-text-primary">{title}</div>
      {description && <div className="mt-1 max-w-md text-[12px] text-text-muted">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ToastContainer() {
  const toasts = useWorkspaceStore((s) => s.toasts);
  const dismissToast = useWorkspaceStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;

  const borderMap = {
    default: 'border-border border-l-4 border-l-accent',
    success: 'border-success/50 border-l-4 border-l-success',
    warning: 'border-warning/50 border-l-4 border-l-warning',
    danger: 'border-danger/60 border-l-4 border-l-danger',
  };

  return (
    <div className="fixed top-14 right-4 z-[60] flex flex-col gap-2 w-[360px] max-w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex items-start justify-between gap-2.5 rounded-[6px] border bg-elevated px-3.5 py-2.5 shadow-xl',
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
            className="shrink-0 rounded-[4px] p-0.5 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
