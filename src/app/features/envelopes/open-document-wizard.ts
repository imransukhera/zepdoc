import { MatDialog } from '@angular/material/dialog';
import { wizardDialogConfig } from '@/shared/wizard-stepper';

export async function openDocumentWizard(dialog: MatDialog) {
  const { DocumentWizard } = await import('./document-wizard');
  return dialog.open<InstanceType<typeof DocumentWizard>, null, boolean>(DocumentWizard, {
    ...wizardDialogConfig,
    width: '680px',
    ariaLabelledBy: 'new-document-title',
  });
}

