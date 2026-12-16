export function finalizationDelay(status: string, attempt: number, hidden: boolean, offline: boolean): number | undefined {
  if (status !== 'PENDING' && status !== 'PROCESSING') return undefined;
  return hidden || offline ? 30000 : Math.min(12000, 2500 * 1.5 ** Math.min(attempt, 5));
}
