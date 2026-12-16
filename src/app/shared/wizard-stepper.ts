import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export const wizardDialogConfig = {
  maxWidth: 'calc(100vw - 24px)',
  maxHeight: 'calc(100dvh - 24px)',
  panelClass: 'wizard-dialog-panel',
  backdropClass: 'wizard-dialog-backdrop',
  autoFocus: 'first-heading' as const,
  disableClose: true,
};

@Component({
  selector: 'zep-wizard-stepper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav [attr.aria-label]="label()">
      <ol [style.--steps]="steps().length">
        @for (item of steps(); track item; let index = $index) {
          <li [class.active]="step() === index" [class.complete]="step() > index" [attr.aria-current]="step() === index ? 'step' : null">
            <span class="number" aria-hidden="true">@if (step() > index) { &#10003; } @else { {{ index + 1 }} }</span>
            <span class="sr-only">{{ item }}</span>
            <span class="step-label" aria-hidden="true">{{ item }}</span>
            @if (compactSteps()[index]; as compact) { <span class="compact-label" aria-hidden="true">{{ compact }}</span> }
          </li>
        }
      </ol>
    </nav>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    ol {
      list-style: none;
      display: grid;
      grid-template-columns: repeat(var(--steps), minmax(0, 1fr));
      gap: 4px;
      margin: 0;
      padding: 6px;
      border-radius: 14px;
      background: var(--surface-muted);
    }
    li {
      display: flex;
      gap: 7px;
      align-items: center;
      justify-content: center;
      padding: 6px 3px;
      border: 1px solid transparent;
      border-radius: 10px;
      color: var(--muted);
      font-size: .73rem;
      font-weight: 500;
      line-height: 1.3;
      text-align: center;
    }
    .number { width: 23px; height: 23px; flex: none; display: grid; place-items: center; border-radius: 50%; background: var(--surface); }
    li.active { background: var(--surface); border-color: var(--line); color: var(--primary); font-weight: 600; }
    .active .number { background: var(--accent); }
    .complete .number { background: var(--positive-bg); color: var(--positive); }
    .compact-label { display: none; }
    @media (max-width: 560px) {
      li:has(.compact-label) .step-label { display: none; }
      .compact-label { display: inline; }
    }
    @media (max-width: 740px) { li { flex-direction: column; gap: 4px; font-size: .67rem; } }
    @media (max-width: 400px) { ol { gap: 2px; padding: 4px; } li { padding-inline: 1px; font-size: .62rem; overflow-wrap: anywhere; } }
  `,
})
export class WizardStepper {
  readonly steps = input.required<readonly string[]>();
  readonly compactSteps = input<readonly string[]>([]);
  readonly step = input.required<number>();
  readonly label = input('Setup steps');
}

