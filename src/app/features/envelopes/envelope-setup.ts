import { RowActions } from '@/shared/row-actions';
import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { ActionState, RequestKey } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { PdfUploader } from '@/features/documents/pdf-uploader';
import { documentService } from '@/features/documents/document-service';
import { fileService, UploadedAsset } from '@/features/files/file-service';
import { openRecipientDialog } from '@/features/recipients/recipient-dialog';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { recipientColor } from '@/features/recipients/colors';
import { recipientService } from '@/features/recipients/recipient-service';
import type { EnvelopeDetail, EnvelopeRecipient } from '@/types/api';
import { envelopeDetailService } from './envelope-detail-service';

@Component({
  standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReactiveFormsModule, PdfUploader, Feedback, Skeleton, MatButtonModule, RowActions, MatMenuModule, CdkDrag, CdkDropList, CdkDragHandle, Status, WorkspaceIcon],
  templateUrl: './envelope-setup.html', styleUrl: './envelope-workspace.scss'
})
export class EnvelopeSetup {
  readonly recipientColor = recipientColor;
  readonly roleLabel = {SIGNER:'Signer',APPROVER:'Approver',CC:'Receives a copy'};
  private readonly route = inject(ActivatedRoute);
  fieldCount(item:EnvelopeDetail, id:string) { return item.document?.fields.filter(field=>field.recipientId===id).length ?? 0; }
  readonly id = this.route.snapshot.paramMap.get('id') ?? '';
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly attachKey = new RequestKey();
  readonly state = new RequestState<EnvelopeDetail>();
  readonly action = new ActionState();
  readonly verified = signal<UploadedAsset | undefined>(undefined);
  readonly details = this.fb.group({ title: ['', Validators.required], subject: ['', Validators.required], message: '', expiresAt: '' });
  readonly documentName = this.fb.control('');
  constructor() {
    const injector = inject(Injector);
    const host = inject(ElementRef<HTMLElement>).nativeElement;
    const initialSection = this.route.snapshot.fragment;
    void this.load().then(() => {
      if (initialSection && ['invitation','source-pdf','recipients'].includes(initialSection)) {
        afterNextRender(() => host.querySelector('#' + initialSection)?.scrollIntoView({ block: 'start' }), { injector });
      }
    });
  }
  editable(item: EnvelopeDetail) { return item.status === 'DRAFT'; }
  load() {
    return this.state.load(async () => {
      const item = await envelopeDetailService.get(this.id);
      this.details.reset({ title: item.title, subject: item.subject, message: item.message ?? '', expiresAt: this.localInput(item.expiresAt) });
      this.documentName.setValue(item.document?.name ?? '');
      return item;
    });
  }
  private localInput(value: string | null) {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }
  saveDetails(item: EnvelopeDetail) {
    return this.action.run(async () => {
      const { title, subject, message, expiresAt } = this.details.getRawValue();
      await envelopeDetailService.update(this.id, { title: title.trim(), subject: subject.trim(), message: message.trim() || null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null, expectedConfigurationVersion: item.configurationVersion });
      await this.load();
    });
  }
  attach(item: EnvelopeDetail, asset: UploadedAsset) {
    return this.action.run(async () => {
      const key = this.attachKey.get({ assetId: asset.id, currentDocument: item.document?.id });
      if (item.document) {
        if (!await confirm(this.dialog, 'Replace working PDF', 'Replacing the working PDF clears its assigned fields. Issued revisions keep their original snapshot.', 'Replace PDF')) return;
        await documentService.replace(this.id, asset.id, item.configurationVersion, true);
      } else await documentService.add(this.id, asset.id, asset.originalFilename, key);
      this.attachKey.clear();
      this.verified.set(undefined);
      await this.load();
    });
  }
  openPdf(assetId: string) {
    return this.action.run(async () => { location.assign((await fileService.downloadUrl(assetId)).downloadUrl); });
  }
  renameDocument() {
    return this.action.run(async () => { await documentService.rename(this.id, this.documentName.value.trim()); await this.load(); });
  }
  removeDocument() {
    return this.action.run(async () => {
      if (!await confirm(this.dialog, 'Remove working PDF', 'The working document and its fields will be removed.', 'Remove PDF')) return;
      await documentService.remove(this.id, true);
      await this.load();
    });
  }
  async openRecipient(item: EnvelopeDetail, person?: EnvelopeRecipient) {
    const changed = await openRecipientDialog(this.dialog, item, person);
    if (changed) await this.load();
  }
  removeRecipient(person: EnvelopeRecipient) {
    return this.action.run(async () => {
      if (!await confirm(this.dialog, 'Remove recipient', `Remove ${person.name} and their working field assignments?`, 'Remove recipient')) return;
      await recipientService.remove(this.id, person.id, true);
      await this.load();
    });
  }
  reorder(item: EnvelopeDetail, event: CdkDragDrop<EnvelopeRecipient[]>) { return this.move(item, event.previousIndex, event.currentIndex); }
  move(item: EnvelopeDetail, from: number, to: number) {
    const recipients = [...item.recipients];
    moveItemInArray(recipients, from, to);
    return this.order(item, item.signingMode, recipients);
  }
  order(item: EnvelopeDetail, mode: EnvelopeDetail['signingMode'], recipients = item.recipients) {
    return this.action.run(async () => {
      await recipientService.updateOrder(this.id, recipients.map(person => person.id), mode, item.configurationVersion);
      await this.load();
    });
  }
}
