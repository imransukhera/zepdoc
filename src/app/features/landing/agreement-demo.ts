import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { DemoStep, sampleAgreement } from './landing-content';

@Component({
  selector: 'zep-agreement-demo',
  standalone: true,
  imports: [WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './agreement-demo.html',
  styleUrl: './agreement-demo.scss',
})
export class AgreementDemo {
  readonly mode = input<DemoStep>('prepare');
  readonly agreement = input<{ document: string; party: string; purpose: string }>(sampleAgreement);
  readonly interactive = input(true);
  readonly showUpload = input(false);
  readonly loaded = signal(false);
  readonly placed = signal({ Signature: false, Date: false });
  readonly field = signal<'Signature' | 'Date'>('Signature');
  readonly parallel = signal(false);
  readonly signed = signal(false);
  readonly filter = signal<'All' | 'Completed'>('All');

  place(field: 'Signature' | 'Date') {
    this.field.set(field);
    this.placed.update(placed => ({ ...placed, [field]: true }));
  }

  readonly envelopes = [
    { name: 'Service agreement', recipient: 'Avery Clarke', status: 'Draft' },
    { name: 'Studio lease', recipient: 'Riley Chen', status: 'In progress' },
    { name: 'Statement of work', recipient: 'Jordan Lee', status: 'Completed' },
  ] as const;
}
