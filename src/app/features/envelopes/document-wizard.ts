import { RowActions } from '@/shared/row-actions';
import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActionState, RequestKey } from '@/shared/action-state';
import { WizardStepper } from '@/shared/wizard-stepper';
import { Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { fileService, UploadedAsset } from '@/features/files/file-service';
import { envelopeService } from './envelope-service';
import { documentService } from '@/features/documents/document-service';
import { recipientService } from '@/features/recipients/recipient-service';
import { duplicateRecipientEmails, normalizedRecipientEmail, RecipientContact } from '@/features/recipients/recipient-assignments';
import { openWizardRecipient, WizardRecipientInput } from './wizard-recipient-dialog';
import { templateService } from '@/features/templates/template-service';
import { templatePreparationService, TemplateRecipient } from '@/features/templates/template-preparation-service';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import type { RecipientRole, TemplateSummary } from '@/types/api';

interface WizardRecipient extends WizardRecipientInput {
  id: string;
}

@Component({
  selector: 'zep-document-wizard',
  standalone: true,
  imports: [ReactiveFormsModule, MatButtonModule, Feedback, Skeleton, WorkspaceIcon, WizardStepper, RowActions, MatMenuModule, CdkDropList, CdkDrag, CdkDragHandle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './document-wizard.html',
  styleUrls: ['../../shared/wizard-shell.scss', './document-wizard.scss'],
})
export class DocumentWizard {
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  protected readonly dialogRef = inject(MatDialogRef<DocumentWizard, boolean>, { optional: true });
  private readonly fb = inject(NonNullableFormBuilder);
  readonly action = new ActionState();
  readonly step = signal(0);
  readonly source = signal<'UPLOAD' | 'TEMPLATE' | null>(null);
  readonly file = signal<UploadedAsset | undefined>(undefined);
  readonly fileName = signal('');
  readonly uploadProgress = signal(0);
  readonly uploading = signal(false);
  readonly templates = signal<TemplateSummary[]>([]);
  readonly templateSearch = this.fb.control('');
  readonly loadingTemplates = signal(false);
  readonly selectedTemplate = signal<TemplateSummary | null>(null);
  readonly templateRecipients = signal<TemplateRecipient[]>([]);
  readonly templateAssignments = signal<Record<string, RecipientContact>>({});
  readonly duplicateAssignments = computed(() => duplicateRecipientEmails(Object.values(this.templateAssignments())));
  readonly normalizedEmail = normalizedRecipientEmail;
  readonly recipients = signal<WizardRecipient[]>([]);
  readonly orderAnnouncement = signal('');
  readonly signingMode = this.fb.control<'PARALLEL' | 'SEQUENTIAL'>('SEQUENTIAL');
  readonly details = this.fb.group({
    title: ['', Validators.required],
    subject: ['', Validators.required],
    message: '',
  });
  private readonly key = new RequestKey();
  protected readonly loadingTemplate = signal(false);
  private controller?: AbortController;
  readonly steps = ['Source', 'Document', 'Recipients', 'Review'];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
  }
  close() {
    if (this.action.busy()) return;
    if (this.dialogRef) this.dialogRef.close(false);
    else void this.router.navigate(['/envelopes']);
  }
  selectSource(source: 'UPLOAD' | 'TEMPLATE') {
    this.source.set(source);
    this.action.error.set('');
    this.step.set(1);
    if (source === 'TEMPLATE') void this.loadTemplates();
  }
  async loadTemplates() {
    this.loadingTemplates.set(true);
    try {
      const page = await templateService.list({ first: 20, status: 'ACTIVE', sort: 'NEWEST' });
      this.templates.set(page.items);
    } catch (error) {
      this.action.error.set(error instanceof Error ? error.message : 'Templates could not be loaded.');
    } finally {
      this.loadingTemplates.set(false);
    }
  }
  async chooseTemplate(template: TemplateSummary) {
    this.selectedTemplate.set(template);
    this.details.patchValue({ title: template.name, subject: template.subject, message: template.message ?? '' });
    this.signingMode.setValue(template.signingMode);
    this.templateRecipients.set([]);
    this.templateAssignments.set({});
    this.loadingTemplate.set(true);
    this.action.error.set('');
    try {
      const preparation = await templatePreparationService.get(template.id);
      if (this.selectedTemplate() !== template) return;
      this.templateRecipients.set(preparation.recipients);
      this.templateAssignments.set(Object.fromEntries(preparation.recipients.map(recipient =>
        [recipient.id, { name: recipient.defaultName ?? '', email: recipient.defaultEmail ?? '' }])));
    } catch (error) {
      if (this.selectedTemplate() !== template) return;
      this.selectedTemplate.set(null);
      this.action.error.set(error instanceof Error ? error.message : 'Template recipients could not be loaded.');
    } finally {
      if (this.selectedTemplate() === template || !this.selectedTemplate()) this.loadingTemplate.set(false);
    }
  }
  chooseTemplateId(event: Event) {
    const id = (event.target as HTMLSelectElement).value;
    const template = this.templates().find(item => item.id === id);
    if (template) void this.chooseTemplate(template);
  }
  selectFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const selected = input.files?.[0];
    if (!selected) return;
    void this.upload(selected);
  }
  drop(event: DragEvent) {
    event.preventDefault();
    const selected = event.dataTransfer?.files[0];
    if (selected) void this.upload(selected);
  }
  async upload(selected: File) {
    if (this.uploading()) return;
    this.uploading.set(true);
    this.uploadProgress.set(0);
    this.controller = new AbortController();
    this.action.error.set('');
    this.file.set(undefined);
    this.fileName.set(selected.name);
    try {
      const asset = await fileService.uploadSourcePdf(selected, value => this.uploadProgress.set(value), this.controller.signal);
      this.file.set(asset);
      if (!this.details.controls.title.value) this.details.controls.title.setValue(selected.name.replace(/\.pdf$/i, ''));
      if (!this.details.controls.subject.value) this.details.controls.subject.setValue(`Please review and sign ${this.details.controls.title.value}`);
    } catch (error) {
      if (!this.controller.signal.aborted) this.action.error.set(error instanceof Error ? error.message : 'The PDF could not be uploaded.');
    } finally {
      this.uploading.set(false);
      this.controller = undefined;
    }
  }
  cancelUpload() { this.controller?.abort(); }
  canContinueDocument() {
    const { title, subject } = this.details.getRawValue();
    return !!title.trim() && !!subject.trim() && (this.source() === 'TEMPLATE' ? !!this.selectedTemplate() : !!this.file());
  }
  canContinueRecipients() {
    if (this.source() === 'UPLOAD') return this.recipients().length > 0;
    const assignments = this.templateAssignments();
    return this.templateRecipients().length > 0 && !this.duplicateAssignments().size &&
      this.templateRecipients().every(({ id, role }) => {
        const name = assignments[id]?.name.trim();
        const email = assignments[id]?.email.trim() ?? '';
        if (!name && !email && role === 'CC') return true;
        return !!name && /^[^\s@]+@[^\s@]+$/.test(email);
      });
  }
  next() {
    this.action.error.set('');
    if (this.step() < 3) this.step.update(value => value + 1);
  }
  back() {
    this.action.error.set('');
    if (this.step() > 0) this.step.update(value => value - 1);
  }
  roleLabel(role: RecipientRole) {
    return { SIGNER: 'Signer', APPROVER: 'Approver', CC: 'Receives a copy' }[role];
  }
  async openRecipient(index?: number) {
    const recipient = index === undefined ? undefined : this.recipients()[index];
    const value = await openWizardRecipient(this.dialog, { recipient });
    if (!value) return;
    this.recipients.update(items => {
      if (index === undefined) return [...items, { ...value, id: crypto.randomUUID() }];
      return items.map((item, i) => i === index ? { ...item, ...value } : item);
    });
  }
  moveRecipient(from: number, to: number) {
    const recipients = this.recipients();
    if (from === to || !recipients[from] || !recipients[to]) return;
    const ordered = [...recipients];
    moveItemInArray(ordered, from, to);
    this.recipients.set(ordered);
    this.orderAnnouncement.set(ordered[to].name + ' moved to position ' + (to + 1) + ' of ' + ordered.length + '.');
  }
  removeRecipient(index: number) { this.recipients.update(items => items.filter((_, itemIndex) => itemIndex !== index)); }
  async assignPlaceholder(person: TemplateRecipient) {
    const assignments = this.templateAssignments();
    const current = assignments[person.id];
    const excludedEmails = Object.entries(assignments)
      .filter(([id]) => id !== person.id).map(([, assignment]) => assignment.email);
    const value = await openWizardRecipient(this.dialog, {
      placeholder: person.roleName,
      recipient: { name: current?.name ?? '', email: current?.email ?? '', role: person.role },
      excludedEmails,
    });
    if (value) this.templateAssignments.update(items => ({ ...items, [person.id]: { name: value.name, email: value.email } }));
  }
  clearAssignment(id: string) {
    this.templateAssignments.update(items => ({ ...items, [id]: { name: '', email: '' } }));
  }
  async finish() {
    if (this.action.busy()) return;
    await this.action.run(async () => {
      let envelopeId: string;
      const details = this.details.getRawValue();
      if (!details.title.trim() || !details.subject.trim()) throw new Error('Enter a document title and email subject.');

      if (this.source() === 'TEMPLATE') {
        const template = this.selectedTemplate();
        if (!template) throw new Error('Select a template.');
        if (!this.canContinueRecipients()) throw new Error('Assign a different email to each required placeholder.');
        const assignments = this.templateRecipients().map(recipient => ({
          templateRecipientId: recipient.id,
          name: this.templateAssignments()[recipient.id]?.name.trim() ?? '',
          email: this.templateAssignments()[recipient.id]?.email.trim() ?? '',
        })).filter(assignment => assignment.name || assignment.email);
        const result = await templateService.createEnvelopeFromTemplate(template.id, {
          expectedConfigurationVersion: template.configurationVersion,
          title: details.title.trim(),
          subject: details.subject.trim(),
          message: details.message.trim() || null,
          recipientAssignments: assignments,
        }, this.key.get({ templateId: template.id, details, assignments }));
        envelopeId = result.envelopeId;
      } else {
        const asset = this.file();
        if (!asset) throw new Error('Upload a PDF first.');
        const envelope = await envelopeService.create({
          title: details.title.trim(), subject: details.subject.trim(), message: details.message.trim() || null,
          signingMode: this.signingMode.value,
        }, this.key.get({ details, signingMode: this.signingMode.value }));
        envelopeId = envelope.id;
        await documentService.add(envelopeId, asset.id, this.details.controls.title.value.trim() || asset.originalFilename,
          this.key.get({ envelopeId, assetId: asset.id }));
        for (const [index, recipient] of this.recipients().entries()) {
          const { name, email, role } = recipient;
          const input = { name, email, role, colorIndex: index };
          await recipientService.add(envelopeId, input, this.key.get({ envelopeId, recipient: input }));
        }
      }
      this.key.clear();
      this.dialogRef?.close(true);
      await this.router.navigate(['/envelopes', envelopeId, 'prepare']);
    });
  }
}
