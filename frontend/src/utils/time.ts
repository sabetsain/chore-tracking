const TZ_DESIGNATOR_RE = /([zZ]|[+-]\d{2}:?\d{2})$/;

export function parseUtcDate(isoString: string): Date {
  if (!isoString || typeof isoString !== 'string') {
    return new Date(NaN);
  }
  let normalized = isoString.trim().replace(' ', 'T');
  if (!normalized) {
    return new Date(NaN);
  }
  if (!TZ_DESIGNATOR_RE.test(normalized)) {
    normalized = `${normalized}Z`;
  }
  return new Date(normalized);
}

export function formatElapsedTime(isoDateString: string): string {
  try {
    const parsed = parseUtcDate(isoDateString);
    if (Number.isNaN(parsed.getTime())) {
      return 'recently';
    }
    const diffMs = Date.now() - parsed.getTime();
    if (diffMs < 0) return 'just now';

    const diffSecs = Math.floor(diffMs / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    return `${diffDays}d`;
  } catch {
    return 'recently';
  }
}

export function formatDateTime(isoDateString: string): string {
  try {
    const date = parseUtcDate(isoDateString);
    if (Number.isNaN(date.getTime())) {
      return isoDateString;
    }
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoDateString;
  }
}
