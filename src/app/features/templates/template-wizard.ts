import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { fileService, UploadedAsset } from '@/features/files/file-service';
import { recipientColor } from '@/features/recipients/colors';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { ActionState, RequestKey } from '@/shared/action-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { WizardStepper } from '@/shared/wizard-stepper';
import type { TemplateSummary } from '@/types/api';
import { compactTemplateSteps, templateSteps } from './open-template-wizard';
import { editPlaceholder, placeholderRoles } from './placeholder-dialog';
import { TemplatePreparation, TemplateRecipient, templatePreparationService } from './template-preparation-service';
import { templateService } from './template-service';

@Component({
  imports: [ReactiveFormsModule, MatButtonModule, WorkspaceIcon, WizardStepper, Feedback, Status],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './template-wizard.html',
  styleUrls: ['../../shared/wizard-shell.scss', './template-wizard.scss'],
})
export class TemplateWizard {
  private readonly initial: TemplatePreparation | null = inject(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialog);
  private readonly ref = inject(MatDialogRef<TemplateWizard, boolean>);
  private readonly router = inject(Router);
  private readonly createKey = new RequestKey();
  private controller?: AbortController;
  protected readonly data = signal(this.initial);
  protected readonly step = signal(this.initial?.document ? 2 : this.initial ? 1 : 0);
  protected readonly steps = templateSteps;
  protected readonly compactSteps = compactTemplateSteps;
  protected readonly recipientColor = recipientColor;
  protected readonly roleLabel = placeholderRoles;
  protected readonly action = new ActionState();
  protected readonly uploading = signal(false);
  protected readonly progress = signal(0);
  protected readonly uploaded = signal<UploadedAsset | undefined>(undefined);
  protected readonly fileName = signal('');
  protected readonly needsRefresh = signal(false);
  protected readonly busy = computed(() => this.action.busy() || this.uploading());
  protected readonly hasSigner = computed(() => this.data()?.recipients.some(person => person.role === 'SIGNER') ?? false);
  protected readonly ordered = computed(() => (this.data()?.recipients ?? [])
    .filter(person => person.role !== 'CC').sort((first, second) => first.signingOrder - second.signingOrder));
  private readonly template = this.initial?.template;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [this.template?.name ?? '', [Validators.required, Validators.maxLength(255)]],
    subject: [this.template?.subject ?? '', [Validators.required, Validators.maxLength(255)]],
    description: this.template?.description ?? '',
    message: this.template?.message ?? '',
    signingMode: this.template?.signingMode ?? 'PARALLEL' as TemplateSummary['signingMode'],
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
  }

  protected close() {
    if (!this.busy()) this.ref.close(!!this.data());
  }

  protected back(index: number) {
    this.action.error.set('');
    const template = this.data()?.template;
    if (index === 0 && template) this.form.reset({
      name: template.name, subject: template.subject, description: template.description ?? '',
      message: template.message ?? '', signingMode: template.signingMode,
    });
    this.step.set(index);
  }

  protected saveDetails() {
    return this.action.run(async () => {
      const { name, subject, description, message, signingMode } = this.form.getRawValue();
      if (this.form.invalid || !name.trim() || !subject.trim()) return;
      const input = { name: name.trim(), subject: subject.trim(), description: description.trim() || null, message: message.trim() || null, signingMode };
      const data = this.data();
      if (!data) {
        const template = await templateService.create(input, this.createKey.get(input));
        this.data.set({ template, document: null, recipients: [], fields: [] });
      } else if (Object.entries(input).some(([key, value]) => value !== data.template[key as keyof typeof input])) {
        const template = await templateService.update(data.template.id, { ...input, expectedConfigurationVersion: data.template.configurationVersion });
        this.data.set({ ...data, template });
      }
      this.step.set(1);
    });
  }

  protected select(event: Event) {
    const input = event.target as HTMLInputElement;
    const selected = input.files?.[0];
    input.value = '';
    if (selected) void this.upload(selected);
  }

  protected drop(event: DragEvent) {
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (this.busy() || !files?.length) return;
    if (files.length !== 1) {
      this.action.error.set('Choose one PDF.');
      return;
    }
    void this.upload(files[0]);
  }

  private async upload(file: File) {
    if (this.busy()) return;
    this.action.error.set('');
    this.uploading.set(true);
    this.progress.set(0);
    this.fileName.set(file.name);
    const controller = new AbortController();
    this.controller = controller;
    try {
      const asset = await fileService.uploadSourcePdf(file, progress => this.progress.set(progress), controller.signal);
      if (!controller.signal.aborted) this.uploaded.set(asset);
    } catch (error) {
      if (!controller.signal.aborted) this.action.error.set(error instanceof Error ? error.message : 'The PDF could not be uploaded.');
    } finally {
      this.controller = undefined;
      this.uploading.set(false);
    }
  }

  protected cancelUpload() { this.controller?.abort(); }

  protected savePdf() {
    return this.action.run(async () => {
      const data = this.data();
      const asset = this.uploaded();
      if (!data || (!asset && !data.document)) return;
      if (asset) {
        const { attachTemplateDocument } = await templatePreparationService.attach(data.template.id, asset.id);
        this.data.set({ ...data, document: attachTemplateDocument });
        this.uploaded.set(undefined);
        await this.refresh(data.template.id);
      }
      this.step.set(2);
    });
  }

  protected async edit(person?: TemplateRecipient) {
    const data = this.data();
    if (!data || this.busy() || this.needsRefresh()) return;
    if (await editPlaceholder(this.dialog, data.template.id, data.recipients, person)) await this.reload();
  }

  protected fieldCount(person: TemplateRecipient) {
    return this.data()?.fields.filter(field => field.recipientId === person.id).length ?? 0;
  }

  protected canMove(person: TemplateRecipient, offset: number) {
    if (this.data()?.template.signingMode !== 'SEQUENTIAL' || person.role === 'CC') return false;
    const list = this.ordered();
    const target = list.findIndex(item => item.id === person.id) + offset;
    return target >= 0 && target < list.length;
  }

  protected move(person: TemplateRecipient, offset: number) {
    return this.action.run(async () => {
      const data = this.data();
      if (!data || !this.canMove(person, offset)) return;
      const ids = this.ordered().map(item => item.id);
      const index = ids.indexOf(person.id);
      ids.splice(index, 1);
      ids.splice(index + offset, 0, person.id);
      await templatePreparationService.reorderRecipients(data.template.id, ids);
      await this.refresh(data.template.id);
    });
  }

  protected remove(person: TemplateRecipient) {
    return this.action.run(async () => {
      const data = this.data();
      if (!data) return;
      const count = this.fieldCount(person);
      if (!await confirm(this.dialog, 'Remove placeholder',
        count ? `Remove ${person.roleName} and its ${count} assigned fields?` : `Remove ${person.roleName}?`, 'Remove placeholder')) return;
      await templatePreparationService.removeRecipient(data.template.id, person.id, { clearAssignedFields: count > 0 });
      await this.refresh(data.template.id);
    });
  }

  protected reload() {
    return this.action.run(async () => {
      const id = this.data()?.template.id;
      if (id) await this.refresh(id);
    });
  }

  private async refresh(id: string) {
    this.needsRefresh.set(true);
    const data = await templatePreparationService.get(id);
    this.data.set(data);
    this.needsRefresh.set(false);
  }

  protected async prepare() {
    const data = this.data();
    if (!data?.document || !this.hasSigner() || this.busy() || this.needsRefresh()) return;
    await this.action.run(async () => {
      if (await this.router.navigate(['/templates', data.template.id, 'prepare'], { queryParams: { setup: '1' } })) this.ref.close(true);
    });
  }
}

