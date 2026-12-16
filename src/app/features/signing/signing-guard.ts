import type { CanDeactivateFn } from '@angular/router';
export const signingGuard: CanDeactivateFn<{ canLeave(): Promise<boolean> }> = page => page.canLeave();
