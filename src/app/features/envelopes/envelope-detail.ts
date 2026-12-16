import { RowActions } from '@/shared/row-actions';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, signal, TemplateRef } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { fileService } from '@/features/files/file-service';
import { recipientColor } from '@/features/recipients/colors';
import { DocumentDialog } from './document-dialog';
import { ActionState, RequestKey } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { EnvelopeDetail as Envelope, EnvelopeValidation } from '@/types/api';
import { EnvelopeActivityTimeline } from '@/features/activity/envelope-activity-timeline';
import { invitationStatusLabel, RevisionDetail, revisionService } from '@/features/revisions/revision-service';
import { FinalizationPanel } from '@/features/finalization/finalization-panel';
import { graphqlRequest } from '@/core/graphql-client';
import { envelopeDetailService } from './envelope-detail-service';

@Component({
  standalone: true, imports: [DatePipe, RouterLink, ReactiveFormsModule, MatButtonModule, MatDialogModule, Feedback, Skeleton, RowActions, MatMenuModule, Status, FinalizationPanel, WorkspaceIcon, EnvelopeActivityTimeline],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './envelope-detail.html', styleUrl: './envelope-workspace.scss'
})
export class EnvelopeDetail {
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  readonly id = this.route.paramMap.get('id') ?? '';
  readonly state = new RequestState<Envelope>();
  readonly revision = new RequestState<RevisionDetail>();
  readonly action = new ActionState();
  readonly notice = signal('');
  readonly recipientColor = recipientColor;
  readonly roleLabel = {SIGNER:'Signer',APPROVER:'Approver',CC:'Receives a copy'};
  readonly fieldCounts = computed(() => {
    const counts: Record<string,number> = {};
    for(const field of this.state.data()?.document?.fields ?? []) counts[field.recipientId] = (counts[field.recipientId] ?? 0) + 1;
    return counts;
  });
  readonly validation = signal<EnvelopeValidation | undefined>(undefined);
  readonly reason = inject(NonNullableFormBuilder).control('');
  private readonly templateKey = new RequestKey();
  private readonly issueKey = new RequestKey();
  private readonly resendKey = new RequestKey();
  private readonly voidKey = new RequestKey();
  readonly invitationLabel = invitationStatusLabel;
  constructor() {
    let terminalRefresh: string | undefined;
    effect(cleanup => {
      const item = this.state.data();
      const revisionId = item?.currentRevisionId;
      if (!revisionId) return;
      // Display results from the requested issue only.
      if (untracked(this.revision.data)?.id !== revisionId) this.revision.data.set(undefined);
      let timer: ReturnType<typeof setTimeout> | undefined;
      let disposed = false;
      let polling = false;
      const read = async () => {
        if(polling || this.revision.loading()) return;
        polling = true;
        await this.loadRevision(revisionId);
        polling = false;
        if(disposed || !this.active(item)) return;
        const revision = this.revision.data();
        if(revision && ['COMPLETED','VOIDED','EXPIRED','DECLINED','SUPERSEDED'].includes(revision.workflowStatus)) {
          if(terminalRefresh !== revisionId) { terminalRefresh=revisionId; void this.load(); }
          return;
        }
        const sending = revision?.recipients.some(person => ['QUEUED','SENDING','RETRY_SCHEDULED'].includes(person.invitationEmailStatus));
        schedule(sending ? 8000 : 25000);
      };
      const schedule = (delay:number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if(document.hidden || !navigator.onLine || this.revision.loading()) schedule(delay);
          else void read();
        },delay);
      };
      void untracked(read);
      const resume = () => {
        if(!document.hidden && navigator.onLine && this.active(item)) schedule(1000);
      };
      document.addEventListener('visibilitychange',resume);
      window.addEventListener('online',resume);
      cleanup(() => { disposed = true; clearTimeout(timer); this.revision.cancel();
        document.removeEventListener('visibilitychange',resume); window.removeEventListener('online',resume); });
    });
    void this.load().then(() => {
      if (this.state.data()?.status === 'DRAFT' && this.route.queryParamMap.has('review')) void this.validate();
    });
  }
  async load() {
    await this.state.load(signal => envelopeDetailService.get(this.id,signal));
  }
  loadRevision(id:string) { return this.revision.load(signal => revisionService.get(this.id,id,signal)); }
  async editDocument(item: Envelope) {
    const saved = await firstValueFrom(this.dialog.open<DocumentDialog,Envelope,Envelope>(DocumentDialog,{data:item,width:'540px'}).afterClosed());
    if(saved) { this.state.data.set(saved); this.validation.set(undefined); this.notice.set('Working document details saved.'); }
  }
  recipientName(id:string) { return this.state.data()?.recipients.find(person => person.id === id)?.name; }
  fileSize(bytes:string) {
    const size = Number(bytes);
    return size > 0 ? size >= 1048576 ? (size/1048576).toFixed(1) + ' MiB' : Math.max(1, Math.round(size/1024)) + ' KiB' : '?';
  }
  source(assetId:string) {
    return this.action.run(async () => {
      const {downloadUrl} = await fileService.downloadUrl(assetId);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    });
  }
  canResend(item:Envelope, person:RevisionDetail['recipients'][number]) {
    return this.active(item) && person.role !== 'CC' && ['ELIGIBLE','INVITED','VIEWED'].includes(person.status) &&
      !['WAITING','QUEUED','SENDING','SUPPRESSED','REVOKED'].includes(person.invitationEmailStatus) && !person.completedAt && !person.declinedAt;
  }
  active(item: Envelope) { return ['SENT','IN_PROGRESS'].includes(item.status); }
  validate() { return this.action.run(async () => { this.validation.set(await envelopeDetailService.validate(this.id)); }); }
  issue(validation: EnvelopeValidation, review: TemplateRef<unknown>) {
    return this.action.run(async () => {
      if (this.state.data()?.status !== 'DRAFT' || !validation.valid) return;
      if(await firstValueFrom(this.dialog.open(review,{width:'560px'}).afterClosed()) !== true) return;
      const version = validation.configurationVersion;
      const issued = await envelopeDetailService.send(this.id,version,this.issueKey.get(version));
      this.notice.set(issued.eligibleRecipientCount ? 'Document issued. Eligible invitations were queued for delivery.' : 'Document issued.');
      this.issueKey.clear();
      this.validation.set(undefined);
      this.reason.reset();
      await this.load();
    });
  }
  voidEnvelope(item: Envelope) {
    return this.action.run(async () => {
      const reason = this.reason.value.trim();
      if (!item.currentRevisionId || !reason) throw new Error('Enter a reason for voiding the active revision.');
      if (!await confirm(this.dialog, 'Void the active revision', 'Existing signing links for this revision will stop working.', 'Void revision')) return;
      await revisionService.void(this.id, item.currentRevisionId, reason, this.voidKey.get([item.currentRevisionId,reason]));
      this.voidKey.clear(); this.reason.reset(); this.validation.set(undefined);
      await this.load();
    });
  }
  resend(recipientId: string) {
    return this.action.run(async () => {
      await revisionService.resend(this.id,recipientId,this.resendKey.get(recipientId));
      this.resendKey.clear();
      this.notice.set('Invitation resend requested.');
      const id = this.state.data()?.currentRevisionId;
      if(id) await this.loadRevision(id);
    });
  }
  remove() {
    return this.action.run(async () => {
      if (!await confirm(this.dialog, 'Delete draft', 'Delete this draft envelope?', 'Delete draft')) return;
      await envelopeDetailService.delete(this.id);
      await this.router.navigateByUrl('/envelopes');
    });
  }
  saveAsTemplate() {
    return this.action.run(async () => {
      const item = this.state.data();
      if (!item) return;
      const input = { envelopeId: item.id, name: item.title };
      const idempotencyKey = this.templateKey.get(input);
      const template = await graphqlRequest<{ saveEnvelopeAsTemplate: { id: string } }>(
        'mutation SaveEnvelopeAsTemplate($input: SaveEnvelopeAsTemplateInput!, $idempotencyKey: String!) { saveEnvelopeAsTemplate(input: $input, idempotencyKey: $idempotencyKey) { id } }',
        { variables: { input, idempotencyKey }, idempotencyKey });
      this.templateKey.clear();
      await this.router.navigate(['/templates', template.saveEnvelopeAsTemplate.id]);
    });
  }
}
