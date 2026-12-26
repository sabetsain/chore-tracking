import React from 'react';
import { cn } from '../../utils/cn';

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string | null;
  className?: string;
  children: React.ReactElement<{
    id?: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }>;
}

export function FormField({
  id,
  label,
  required = false,
  helperText,
  error,
  className,
  children,
}: FormFieldProps) {
  const helperId = helperText ? `${id}-helper` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined;

  const enhancedChild = React.isValidElement(children)
    ? React.cloneElement(children, {
        id: children.props.id ?? id,
        'aria-describedby': describedBy ?? children.props['aria-describedby'],
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })
    : children;

  return (
    <div className={cn('space-y-1', className)}>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-ink-primary font-sans"
      >
        {label}
        {required && (
          <span className="text-accent-crimson ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {enhancedChild}
      {error && (
        <p id={errorId} role="alert" className="text-[11px] font-sans font-medium text-accent-crimson dark:text-red-300">
          {error}
        </p>
      )}
      {helperText && !error && (
        <p id={helperId} className="text-[11px] font-sans text-ink-secondary">
          {helperText}
        </p>
      )}
    </div>
  );
}

export default FormField;
