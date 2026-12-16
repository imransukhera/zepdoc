import { MatDialog } from '@angular/material/dialog';
import { wizardDialogConfig } from '@/shared/wizard-stepper';
import type { TemplatePreparation } from './template-preparation-service';

export const templateSteps = ['Template details', 'Upload PDF', 'Recipient placeholders', 'Prepare document', 'Review and save'] as const;
export const compactTemplateSteps = ['Details', 'Upload PDF', 'Recipients', 'Prepare', 'Review'] as const;

export async function openTemplateWizard(dialog: MatDialog, preparation: TemplatePreparation | null = null) {
  const { TemplateWizard } = await import('./template-wizard');
  const id = 'template-creation-wizard';
  return dialog.getDialogById(id) ?? dialog.open(TemplateWizard, {
    ...wizardDialogConfig,
    id,
    width: '780px',
    data: preparation,
    ariaLabelledBy: 'template-wizard-title',
  });
}

