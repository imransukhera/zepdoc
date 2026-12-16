import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DocumentWizard } from './document-wizard';

@Component({
  standalone: true, imports: [DocumentWizard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main class="wizard-route"><zep-document-wizard/></main>`
})
export class EnvelopeCreate {}
