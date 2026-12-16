export class ApiError extends Error {
  constructor(message: string, readonly status?: number, readonly code?: string,
    readonly requestId?: string, readonly retryAfter?: number) {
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

export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Something went wrong. Please try again.';
  if (error instanceof ApiError) {
    const retry = error.retryAfter ? ` Try again in ${error.retryAfter} seconds.` : '';
    return error.message + retry;
  }
  return error.message;
}
