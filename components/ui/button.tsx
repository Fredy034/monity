import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-center text-sm font-semibold outline-none transition focus-visible:ring-4 focus-visible:ring-action/30 disabled:cursor-not-allowed disabled:opacity-60';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-action text-white shadow-sm hover:bg-action-hover',
  secondary:
    'border-line bg-surface text-content-muted shadow-sm hover:border-line-strong hover:bg-surface-muted hover:text-content',
  danger: 'border-negative/30 bg-surface text-negative shadow-sm hover:border-negative/60 hover:bg-negative/10',
};

/** For links that look like buttons. Buttons should use the component. */
export function buttonClass(variant: ButtonVariant = 'secondary') {
  return `${BASE} ${VARIANTS[variant]}`;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  fullWidthOnMobile?: boolean;
};

export function Button({
  variant = 'secondary',
  fullWidthOnMobile = false,
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={`${buttonClass(variant)} ${fullWidthOnMobile ? 'w-full sm:w-auto' : ''} ${className}`}
    />
  );
}
