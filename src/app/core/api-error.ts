export interface ApiFieldError { field: string; message: string }

export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly code?: string,
    readonly requestId?: string, readonly retryAfter?: number, readonly fields: readonly ApiFieldError[] = []) {
    super(message);
  }
  get authenticationFailure() { return this.status === 401 || this.code === 'UNAUTHENTICATED'; }
  get conflict() { return this.status === 409 || this.code === 'CONFLICT'; }
  get statusCode() { return this.status; }
}

export function retrySeconds(value: unknown, now = Date.now()): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const raw = String(value).trim();
  if (!raw) return undefined;
  const seconds = /^\d+$/.test(raw) ? Number(raw) : Math.ceil((Date.parse(raw) - now) / 1000);
  return Number.isFinite(seconds) ? Math.max(0, seconds) : undefined;
}

function formatRetryDelay(seconds: number): string {
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;

  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) return totalMinutes === 1 ? '1 minute' : `${totalMinutes} minutes`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hourLabel = hours === 1 ? '1 hour' : `${hours} hours`;
  const minuteLabel = minutes === 1 ? '1 minute' : `${minutes} minutes`;
  return minutes ? `${hourLabel} ${minuteLabel}` : hourLabel;
}

export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Something went wrong. Please try again.';
  if (error instanceof ApiError && error.retryAfter) {
    const message = error.message.replace(/\s+(?:please )?try again later\.$/i, '');
    const separator = /[.!?]$/.test(message) ? ' ' : '. ';
    return `${message}${separator}Try again in ${formatRetryDelay(error.retryAfter)}.`;
  }
  return error.message;
}
