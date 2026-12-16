import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { DialogMutation, FormDialog } from '@/shared/form-dialog';
import { Contact, contactService } from './contact-service';

@Component({
  imports: [FormDialog, ReactiveFormsModule, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zep-form-dialog [title]="contact ? 'Edit contact' : 'Add contact'" description="First name and email are required."
      submitLabel="Save contact" [disabled]="form.invalid" [busy]="action.busy()" [error]="action.error()" (submitted)="save()">
      <div class="form-dialog-grid" [formGroup]="form">
        <label class="field">First name *
          <span class="field-with-icon"><zep-icon name="people"/><input formControlName="firstName" placeholder="e.g. Alex" autocomplete="given-name" required cdkFocusInitial></span></label>
        <label class="field">Last name
          <span class="field-with-icon"><zep-icon name="people"/><input formControlName="lastName" placeholder="e.g. Morgan" autocomplete="family-name"></span></label>
        <label class="field">Email *
          <span class="field-with-icon"><zep-icon name="envelope"/><input type="email" formControlName="email" placeholder="alex@example.com" autocomplete="email" required></span></label>
        <label class="field">Phone
          <span class="field-with-icon"><zep-icon name="people"/><input type="tel" formControlName="phone" placeholder="+1 555 000 0000" autocomplete="tel"></span></label>
        <label class="field">Company
          <span class="field-with-icon"><zep-icon name="document"/><input formControlName="company" placeholder="Company name" autocomplete="organization"></span></label>
        <label class="field">Job title
          <span class="field-with-icon"><zep-icon name="document"/><input formControlName="jobTitle" placeholder="Job title" autocomplete="organization-title"></span></label>
        <label class="field form-dialog-wide">Notes
          <span class="field-with-icon"><zep-icon name="document"/><textarea formControlName="notes" rows="3" placeholder="Optional notes"></textarea></span></label>
      </div>
    </zep-form-dialog>`,
})
export class ContactDialog {
  readonly contact: Contact | null = inject(MAT_DIALOG_DATA);
  readonly action = new DialogMutation(inject(MatDialogRef<ContactDialog, Contact>));
  readonly form = inject(NonNullableFormBuilder).group({
    firstName: [this.contact?.firstName ?? '', Validators.required],
    lastName: this.contact?.lastName ?? '',
    email: [this.contact?.email ?? '', [Validators.required, Validators.email]],
    phone: this.contact?.phone ?? '',
    company: this.contact?.company ?? '',
    jobTitle: this.contact?.jobTitle ?? '',
    notes: this.contact?.notes ?? '',
  });

  save() {
    return this.action.save(async () => {
      const value = this.form.getRawValue();
      if (!value.firstName.trim() || this.form.invalid) throw new Error('Enter a first name and valid email address.');
      const input = {
        firstName: value.firstName.trim(), lastName: value.lastName.trim() || null, email: value.email.trim(),
        phone: value.phone.trim() || null, company: value.company.trim() || null,
        jobTitle: value.jobTitle.trim() || null, notes: value.notes.trim() || null,
      };
      return this.contact ? contactService.update(this.contact.id, input) : contactService.create(input);
    });
  }
}

