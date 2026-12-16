import type { CanDeactivateFn } from '@angular/router';
export const editorGuard: CanDeactivateFn<{ canLeave(): Promise<boolean> }> = page => page.canLeave();
