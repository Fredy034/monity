import { cloneElement, type ReactElement, type ReactNode, useId } from 'react';

type ControlProps = { id?: string; 'aria-describedby'?: string };

type FieldProps = {
  label: string;
  help?: ReactNode;
  className?: string;
  /** One input or select. It receives the id that its label points to. */
  children: ReactElement<ControlProps>;
};

export function Field({ label, help, className, children }: FieldProps) {
  const id = useId();
  const helpId = `${id}-help`;

  return (
    <div className={className}>
      <label htmlFor={id} className='mb-2 block text-sm font-medium text-content-muted'>
        {label}
      </label>
      {cloneElement(children, { id, ...(help ? { 'aria-describedby': helpId } : {}) })}
      {help ? (
        <p id={helpId} className='mt-2 text-xs text-content-subtle'>
          {help}
        </p>
      ) : null}
    </div>
  );
}
