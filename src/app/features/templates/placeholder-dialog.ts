import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { openWizardRecipient } from '@/features/envelopes/wizard-recipient-dialog';
import { normalizedRecipientEmail, RecipientContact } from '@/features/recipients/recipient-assignments';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { DialogMutation, FormDialog, formDialogConfig } from '@/shared/form-dialog';
import type { RecipientRole } from '@/types/api';
import { templatePreparationService, TemplateRecipient } from './template-preparation-service';

interface PlaceholderData {
  templateId: string;
  recipient?: TemplateRecipient;
  recipients: readonly TemplateRecipient[];
}

export const placeholderRoles: Record<RecipientRole, string> = {
  SIGNER: 'Signer',
  APPROVER: 'Approver',
  CC: 'Receives a copy',
};

@Component({
  imports: [ReactiveFormsModule, WorkspaceIcon, FormDialog, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zep-form-dialog [title]="data.recipient ? 'Edit placeholder' : 'Add placeholder'"
      description="Give this role a unique name and optionally choose a default contact."
      submitLabel="Save placeholder" [disabled]="form.invalid || !form.controls.roleName.value.trim() || duplicateName()"
      [busy]="action.busy()" [error]="action.error()" (submitted)="save()">
      <div class="form-dialog-grid" [formGroup]="form">
        <label class="field form-dialog-wide"><span>Placeholder name <span class="required-mark" aria-hidden="true">*</span></span>
          <span class="field-with-icon"><zep-icon name="people"/><input formControlName="roleName" placeholder="e.g. Hiring manager" maxlength="100" required cdkFocusInitial></span>
          @if (duplicateName()) { <span class="assignment-error">A placeholder with this name already exists.</span> }
        </label>
        <label class="field form-dialog-wide">Role
          <select formControlName="role" required>
            <option value="SIGNER">Signer</option><option value="APPROVER">Approver</option><option value="CC">Receives a copy</option>
          </select>
        </label>
      </div>
      <section class="template-assignment default-template-contact" aria-label="Default contact">
        <span class="template-assignment-icon"><zep-icon name="people"/></span>
        <div><h3>Default contact <small class="muted">Optional</small></h3>
          @if (defaultContact(); as contact) { <strong>{{ contact.name }}</strong><small>{{ contact.email }}</small> }
          @else { <p>Choose a contact to prefill this placeholder.</p> }
        </div>
        <div class="template-assignment-actions">
          <button type="button" mat-stroked-button [disabled]="action.busy()" (click)="chooseContact()">{{ defaultContact() ? 'Change contact' : 'Select contact' }}</button>
          @if (defaultContact()) { <button type="button" mat-icon-button [disabled]="action.busy()" aria-label="Clear default contact" (click)="defaultContact.set(null)"><zep-icon name="close"/></button> }
        </div>
      </section>
    </zep-form-dialog>
  `,
})
export class PlaceholderDialog {
  protected readonly data: PlaceholderData = inject(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialog);
  private readonly otherPlaceholders = this.data.recipients.filter(person => person.id !== this.data.recipient?.id);
  protected readonly defaultContact = signal<RecipientContact | null>(
    this.data.recipient?.defaultName || this.data.recipient?.defaultEmail
      ? { name: this.data.recipient.defaultName ?? '', email: this.data.recipient.defaultEmail ?? '' }
      : null,
  );
  protected readonly action = new DialogMutation(inject(MatDialogRef<PlaceholderDialog, boolean>));
  protected readonly form = inject(NonNullableFormBuilder).group({
    roleName: [this.data.recipient?.roleName ?? '', [Validators.required, Validators.maxLength(100)]],
    role: this.data.recipient?.role ?? 'SIGNER' as RecipientRole,
  });

  protected duplicateName() {
    const name = this.form.controls.roleName.value.trim().toLowerCase();
    return this.otherPlaceholders.some(person => person.roleName.trim().toLowerCase() === name);
  }

  protected async chooseContact() {
    const current = this.defaultContact();
    const result = await openWizardRecipient(this.dialog, {
      placeholder: this.form.controls.roleName.value.trim() || 'default contact',
      recipient: { name: current?.name ?? '', email: current?.email ?? '', role: this.form.controls.role.value },
      excludedEmails: this.otherPlaceholders.map(person => person.defaultEmail ?? ''),
    });
    if (result) this.defaultContact.set({ name: result.name, email: result.email });
  }

  save() {
    const { roleName, role } = this.form.getRawValue();
    if (!roleName.trim() || this.form.invalid || this.duplicateName()) return;
    const contact = this.defaultContact();
    const input = { roleName: roleName.trim(), role, defaultName: contact?.name || null, defaultEmail: contact?.email || null };
    const email = normalizedRecipientEmail(input.defaultEmail ?? '');
    return this.action.save(async () => {
      if (email && this.otherPlaceholders.some(person => normalizedRecipientEmail(person.defaultEmail ?? '') === email)) {
        throw new Error('This default contact is already assigned to another placeholder.');
      }
      if (this.data.recipient) await templatePreparationService.updateRecipient(this.data.templateId, this.data.recipient.id, input);
      else await templatePreparationService.addRecipient(this.data.templateId, input);
      return true;
    });
  }
}

export function editPlaceholder(dialog: MatDialog, templateId: string, recipients: readonly TemplateRecipient[], recipient?: TemplateRecipient) {
  return firstValueFrom(dialog.open<PlaceholderDialog, PlaceholderData, boolean>(PlaceholderDialog, {
    ...formDialogConfig,
    data: { templateId, recipients, recipient },
  }).afterClosed());
}

