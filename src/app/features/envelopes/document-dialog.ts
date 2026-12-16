import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ActionState, RequestKey } from '@/shared/action-state';
import { Feedback } from '@/shared/ui';
import type { EnvelopeDetail, EnvelopeSummary } from '@/types/api';
import { envelopeService } from './envelope-service';
import { envelopeDetailService } from './envelope-detail-service';

@Component({
  standalone: true, imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, Feedback],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<h2 mat-dialog-title>{{ existing ? 'Edit document details' : 'New document' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()"><mat-dialog-content class="stack">
      @if (existing?.currentRevisionId) { <p class="notice">Changes apply to the working configuration. Issued revisions retain their original content.</p> }
      <label class="field">Document title<input formControlName="title" maxlength="255" required></label>
      <label class="field">Email subject<input formControlName="subject" maxlength="255" required></label>
      <label class="field">Invitation message<textarea formControlName="message" rows="4" maxlength="10000"></textarea></label>
      @if (!existing) {
        <label class="field">Signing mode<select formControlName="signingMode"><option value="PARALLEL">Parallel</option><option value="SEQUENTIAL">Sequential</option></select></label>
      }
      <zep-feedback [error]="action.error()" [loading]="action.busy()"/>
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button type="button" mat-dialog-close [disabled]="action.busy()">Cancel</button>
      <button mat-flat-button [disabled]="action.busy() || form.invalid">{{ existing ? 'Save changes' : 'Create document' }}</button></mat-dialog-actions></form>`
})
export class DocumentDialog {
  readonly existing: EnvelopeDetail | null = inject(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialogRef<DocumentDialog, EnvelopeSummary>);
  private readonly key = new RequestKey();
  readonly action = new ActionState();
  readonly form = inject(NonNullableFormBuilder).group({
    title: [this.existing?.title ?? '', Validators.required],
    subject: [this.existing?.subject ?? '', Validators.required],
    message: this.existing?.message ?? '',
    signingMode: (this.existing?.signingMode ?? 'PARALLEL') as EnvelopeSummary['signingMode'],
  });
  save() {
    return this.action.run(async () => {
      const {title, subject, message, signingMode} = this.form.getRawValue();
      if (!title.trim() || !subject.trim()) throw new Error('Enter a document title and email subject.');
      const fields = { title:title.trim(), subject:subject.trim(), message:message.trim() || null };
      this.dialog.disableClose = true;
      try {
        const body = {...fields, signingMode};
        const document = this.existing ? await envelopeDetailService.update(this.existing.id, {...fields, expectedConfigurationVersion:this.existing.configurationVersion})
          : await envelopeService.create(body,this.key.get(body));
        this.dialog.close(document);
      } finally { this.dialog.disableClose = false; }
    });
  }
}
