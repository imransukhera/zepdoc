import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { WorkspaceIcon } from '@/layouts/workspace-icon';

@Component({
  selector: 'zep-row-actions',
  imports: [MatButtonModule, MatMenuModule, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" mat-icon-button [matMenuTriggerFor]="menu()" [disabled]="disabled()"
      [attr.aria-label]="'Actions for ' + record()">
      <zep-icon name="more"/>
    </button>
  `,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    button { width: 40px; height: 40px; padding: 0; color: var(--muted); }
    button:hover, button[aria-expanded="true"] { color: var(--ink); background: var(--surface-muted); }
    zep-icon { font-size: 1rem; }
  `,
})
export class RowActions {
  readonly menu = input.required<MatMenu>();
  readonly record = input.required<string>();
  readonly disabled = input(false);
}

