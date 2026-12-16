import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { debounceTime, distinctUntilChanged, firstValueFrom, map, tap } from 'rxjs';
import { AuthState } from '@/core/auth';
import { Contact, contactName, contactService } from '@/features/contacts/contact-service';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { normalizedRecipientEmail, RecipientContact } from '@/features/recipients/recipient-assignments';
import { FormDialog, formDialogConfig } from '@/shared/form-dialog';
import { RequestState } from '@/shared/request-state';
import type { RecipientRole } from '@/types/api';

export interface WizardRecipientInput extends RecipientContact {
  role: RecipientRole;
}

type ContactPage = Awaited<ReturnType<typeof contactService.list>>;

interface WizardRecipientData {
  recipient?: WizardRecipientInput;
  placeholder?: string;
  excludedEmails?: readonly string[];
}

@Component({
  imports: [ReactiveFormsModule, MatButtonModule, WorkspaceIcon, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wizard-recipient-dialog.html',
  styleUrl: './wizard-recipient-dialog.scss',
})
export class WizardRecipientDialog {
  private readonly auth = inject(AuthState);
  private readonly ref = inject(MatDialogRef<WizardRecipientDialog, WizardRecipientInput>);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly data: WizardRecipientData = inject(MAT_DIALOG_DATA);
  protected readonly editing = this.data.recipient;
  private readonly excludedEmails = new Set(this.data.excludedEmails?.map(normalizedRecipientEmail));
  protected readonly contacts = new RequestState<ContactPage>();
  protected readonly search = this.fb.control('');
  protected readonly searchPending = signal(false);
  protected readonly contactName = contactName;
  protected readonly form = this.fb.group({
    name: [this.editing?.name ?? '', [Validators.required, Validators.maxLength(200)]],
    email: [this.editing?.email ?? '', [Validators.required, Validators.email, Validators.maxLength(254)]],
    role: this.editing?.role ?? 'SIGNER' as RecipientRole,
  });
  protected readonly roleDescription: Record<RecipientRole, string> = {
    SIGNER: 'Fills in assigned fields and signs.',
    APPROVER: 'Reviews and approves the document.',
    CC: 'Receives a copy of the document.',
  };
  private lastCursor?: string;

  constructor() {
    this.search.valueChanges.pipe(
      map(value => value.trim()),
      distinctUntilChanged(),
      tap(() => {
        this.contacts.cancel();
        this.searchPending.set(true);
        this.contacts.data.set(undefined);
      }),
      debounceTime(250),
      takeUntilDestroyed(),
    ).subscribe(() => void this.loadContacts());
    void this.loadContacts();
  }

  protected loadContacts(after?: string) {
    const query = this.search.value.trim();
    const current = after ? this.contacts.data()?.items ?? [] : [];
    this.lastCursor = after;
    this.searchPending.set(false);
    return this.contacts.load(async signal => {
      const page = await contactService.list(query, 'NAME', 20, after, signal);
      const loadedIds = new Set(current.map(contact => contact.id));
      return { ...page, items: [...current, ...page.items.filter(contact => !loadedIds.has(contact.id))] };
    });
  }

  protected retry() { return this.loadContacts(this.lastCursor); }

  protected unavailable(email: string) { return this.excludedEmails.has(normalizedRecipientEmail(email)); }

  protected useContact(contact: Contact) {
    if (this.unavailable(contact.email)) return;
    this.form.patchValue({ name: contactName(contact), email: contact.email });
  }

  protected selected(contact: Contact) {
    return this.form.controls.email.value === contact.email && this.form.controls.name.value === contactName(contact);
  }

  protected addSelf() {
    const user = this.auth.user();
    this.form.reset({
      name: [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim(),
      email: user?.email ?? '',
      role: this.data.placeholder ? this.form.controls.role.value : 'SIGNER',
    });
  }

  protected save() {
    const { name, email, role } = this.form.getRawValue();
    if (!name.trim() || this.form.invalid || this.unavailable(email)) return;
    this.ref.close({ name: name.trim(), email: email.trim(), role });
  }
}


export function openWizardRecipient(dialog: MatDialog, data: WizardRecipientData = {}) {
  return firstValueFrom(dialog.open<WizardRecipientDialog, WizardRecipientData, WizardRecipientInput>(WizardRecipientDialog, {
    ...formDialogConfig,
    panelClass: [formDialogConfig.panelClass, 'wizard-recipient-panel'],
    data,
  }).afterClosed());
}
