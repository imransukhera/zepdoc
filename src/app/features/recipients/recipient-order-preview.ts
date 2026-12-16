import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WorkspaceIcon } from '@/layouts/workspace-icon';

@Component({
  selector: 'zep-recipient-order-preview',
  imports: [WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'recipient-order-preview', 'aria-hidden': 'true' },
  template: `
    <zep-icon name="grip"/>
    <div><strong>{{ name() }}</strong><small>{{ detail() }}</small></div>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 10px; box-sizing: border-box; min-width: 0; max-width: calc(100vw - 24px); padding: 7px 12px; border: 1px solid var(--primary); border-radius: 10px; background: var(--surface); box-shadow: 0 8px 20px #19244030; color: var(--ink); }
    :host(.cdk-drag-preview) { z-index: 1200 !important; }
    zep-icon { color: var(--muted); flex: none; }
    div { min-width: 0; }
    strong, small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    strong { font-size: .86rem; }
    small { color: var(--muted); font-size: .75rem; }
  `,
})
export class RecipientOrderPreview {
  readonly name = input.required<string>();
  readonly detail = input('');
}

