export interface NormalizedRect { x: number; y: number; width: number; height: number }
export function normalizeRect(input: NormalizedRect): NormalizedRect {
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  const width = clamp(input.width, 0.01, 1);
  const height = clamp(input.height, 0.01, 1);
  return { x: clamp(input.x, 0, 1 - width), y: clamp(input.y, 0, 1 - height), width, height };
}
export function pagePoint(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>, x: number, y: number) {
  return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
}
