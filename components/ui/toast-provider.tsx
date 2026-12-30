'use client';

import { useI18n } from '@/lib/i18n/client';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

type ToastVariant = 'success' | 'error';

type ToastItem = {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
};

type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
};

type ToastContextValue = {
  addToast: (input: ToastInput) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((input: ToastInput) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const toast: ToastItem = {
      id,
      title: input.title,
      description: input.description,
      variant: input.variant ?? 'success',
    };

    setToasts((previous) => [...previous.slice(-2), toast]);

    // Errors stay until the person closes them.
    if (toast.variant === 'error') return;

    window.setTimeout(() => {
      setToasts((previous) => previous.filter((item) => item.id !== id));
    }, 3500);
  }, []);

  const value = useMemo(() => ({ addToast }), [addToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className='pointer-events-none fixed inset-x-4 bottom-20 z-100 flex flex-col gap-2 sm:left-auto sm:right-6 sm:bottom-6 sm:w-96'>
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className='pointer-events-auto flex items-start justify-between gap-3 rounded-2xl border border-line bg-surface-raised px-4 py-3 text-sm text-content shadow-xl'
            role={toast.variant === 'error' ? 'alert' : 'status'}
          >
            <div className='min-w-0'>
              <p className={`font-semibold ${toast.variant === 'success' ? 'text-positive' : 'text-negative'}`}>
                {toast.title}
              </p>
              {toast.description ? <p className='mt-1 text-content-muted'>{toast.description}</p> : null}
            </div>
            <button
              type='button'
              aria-label={t('common.closeNotice')}
              className='-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg text-content-muted hover:bg-surface-muted'
              onClick={() => setToasts((previous) => previous.filter((item) => item.id !== toast.id))}
            >
              <span aria-hidden='true'>×</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider.');
  }

  return context;
}
