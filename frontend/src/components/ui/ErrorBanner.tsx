import { AlertCircle } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface ErrorBannerProps {
  message?: string | null;
  className?: string;
}

export function ErrorBanner({ message, className }: ErrorBannerProps) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className={cn(
        'p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800',
        'text-accent-crimson dark:text-red-300 text-xs flex items-center gap-2 font-sans font-medium',
        className
      )}
    >
      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export default ErrorBanner;
