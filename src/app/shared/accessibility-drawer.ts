import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AccessibilityPreferences, accessibilityOptions } from '@/core/accessibility';
import { ThemeService } from '@/core/theme';
import { IconName, WorkspaceIcon } from '@/layouts/workspace-icon';

const modes = [
  { id: 'light', label: 'Light', icon: 'sun' },
  { id: 'dark', label: 'Dark', icon: 'moon' },
  { id: 'system', label: 'System', icon: 'sessions' },
] as const;
const icons: Record<typeof accessibilityOptions[number]['key'], IconName> = {
  contrast: 'contrast', motion: 'activity', spacing: 'text', links: 'link', focus: 'focus',
};

@Component({
  imports: [MatButtonModule, MatDialogModule, MatSlideToggleModule, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accessibility-drawer.html',
  styleUrl: './accessibility-drawer.scss',
})
export class AccessibilityDrawer {
  protected readonly preferences = inject(AccessibilityPreferences);
  protected readonly theme = inject(ThemeService);
  protected readonly modes = modes;
  protected readonly options = accessibilityOptions;
  protected readonly icons = icons;

  protected reset() {
    this.preferences.reset();
    this.theme.set('system');
  }
}

export function openAccessibilityDrawer(dialog: MatDialog, offset = 0, restoreFocus = true) {
  const id = 'accessibility-preferences';
  return dialog.getDialogById(id) ?? dialog.open(AccessibilityDrawer, {
    id,
    width: '420px',
    maxWidth: `calc(100vw - ${offset}px)`,
    height: '100dvh',
    maxHeight: '100dvh',
    position: { top: '0', left: offset + 'px' },
    panelClass: 'accessibility-drawer-panel',
    ariaLabelledBy: 'accessibility-title',
    autoFocus: 'first-heading',
    restoreFocus,
  });
}

