import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Contact, contactName, contactService } from '@/features/contacts/contact-service';
import { RequestKey } from '@/shared/action-state';
import { DialogMutation, FormDialog, formDialogConfig } from '@/shared/form-dialog';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback } from '@/shared/ui';
import type { EnvelopeDetail, EnvelopeRecipient, RecipientRole } from '@/types/api';
import { recipientColor } from './colors';
import { recipientService } from './recipient-service';

interface RecipientDialogData { envelope: EnvelopeDetail; recipient?: EnvelopeRecipient }
const colors = ['Teal','Blue','Violet','Amber','Pink','Cyan','Red','Green'];

@Component({
  imports: [FormDialog, MatButtonModule, ReactiveFormsModule, Feedback],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zep-form-dialog [title]="data.recipient ? 'Edit recipient' : 'Add recipient'"
      description="Choose who receives the document and what they can do."
      [submitLabel]="data.recipient ? 'Save recipient' : 'Add recipient'" [disabled]="form.invalid"
      [busy]="action.busy()" [error]="action.error()" (submitted)="save()">
      <div [formGroup]="form" class="form-dialog-grid">
        <label class="field">Name<input formControlName="name" autocomplete="name" required cdkFocusInitial></label>
        <label class="field">Email<input formControlName="email" type="email" autocomplete="email" required></label>
        <label class="field">Role<select formControlName="role">
          <option value="SIGNER">Signer</option><option value="APPROVER">Approver</option><option value="CC">Receives a copy</option>
        </select></label>
        <label class="field">Color<select formControlName="colorIndex">
          @for (label of colors; track label) { <option [ngValue]="$index">{{ label }}</option> }
        </select></label>
      </div>
      @if (clearsFields()) { <p class="notice dialog-notice">Changing this role clears the recipient's assigned working fields.</p> }
      <details class="dialog-contact-picker"><summary>Choose a saved contact</summary>
        <div class="stack"><label class="field">Find a contact<input type="search" [formControl]="contactSearch" placeholder="Search saved contacts" (keydown.enter)="$event.preventDefault(); findContacts()"></label>
          <div><button type="button" mat-stroked-button (click)="findContacts()" [disabled]="contacts.loading() || action.busy()">Search contacts</button></div>
          <zep-feedback [error]="contacts.error()" [loading]="contacts.loading()"/>
          @if (contacts.data(); as matches) {
            @for (contact of matches; track contact.id) {
              <div><button type="button" mat-button (click)="useContact(contact)" [disabled]="action.busy()">{{ contact.firstName }} {{ contact.lastName }} · {{ contact.email }}</button></div>
            } @empty { <p>No matching contacts.</p> }
          }
        </div>
      </details>
    </zep-form-dialog>`,
})
export class RecipientDialog {
  readonly data: RecipientDialogData = inject(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject(MatDialogRef<RecipientDialog, boolean>);
  private readonly key = new RequestKey();
  private readonly fb = inject(NonNullableFormBuilder);
  readonly action = new DialogMutation(this.ref);
  readonly contacts = new RequestState<Contact[]>();
  readonly contactSearch = this.fb.control('');
  readonly colors = colors;
  readonly swatch = recipientColor;
  readonly form = this.fb.group({
    name: [this.data.recipient?.name ?? '', Validators.required],
    email: [this.data.recipient?.email ?? '', [Validators.required, Validators.email]],
    role: (this.data.recipient?.role ?? 'SIGNER') as RecipientRole,
    colorIndex: this.data.recipient?.colorIndex ?? 0,
  });
  private readonly selectedRole = signal(this.form.controls.role.value);
  readonly clearsFields = computed(() => !!this.data.recipient && this.data.recipient.role !== this.selectedRole() &&
    !!this.data.envelope.document?.fields.some(field => field.recipientId === this.data.recipient?.id));

  constructor() {
    this.form.controls.role.valueChanges.pipe(takeUntilDestroyed()).subscribe(role => this.selectedRole.set(role));
  }
  findContacts() {
    return this.contacts.load(async signal => (await contactService.list(this.contactSearch.value.trim(), 'NAME', 10, undefined, signal)).items);
  }
  useContact(contact: Contact) { this.form.patchValue({ name: contactName(contact), email: contact.email }); }
  async save() {
    if (this.action.busy()) return;
    const clearAssignedFields = this.clearsFields();
    if (clearAssignedFields && !await confirm(this.dialog, 'Change recipient role',
      'Changing this role clears the recipient’s assigned working fields.', 'Change role')) return;
    await this.action.save(async () => {
      const input = this.form.getRawValue();
      input.name = input.name.trim();
      input.email = input.email.trim();
      if (!input.name || this.form.invalid) throw new Error('Enter a name and valid email address.');
      const { envelope, recipient } = this.data;
      if (recipient) {
        await recipientService.update(envelope.id, recipient.id,
          { ...input, expectedConfigurationVersion: envelope.configurationVersion, clearAssignedFields });
      } else {
        await recipientService.add(envelope.id, input, this.key.get(input));
      }
      return true;
    });
  }
}

export function openRecipientDialog(dialog: MatDialog, envelope: EnvelopeDetail, recipient?: EnvelopeRecipient) {
  return firstValueFrom(dialog.open<RecipientDialog, RecipientDialogData, boolean>(RecipientDialog,
    { ...formDialogConfig, data: { envelope, recipient } }).afterClosed());
}

