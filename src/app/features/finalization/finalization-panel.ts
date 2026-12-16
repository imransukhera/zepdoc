import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActionState, RequestKey } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { PdfViewer } from '@/features/documents/pdf-viewer';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { CompletionLinkInfo, FinalizationStatus, finalizationService } from './finalization-service';
import { finalizationDelay } from './poll-policy';

@Component({
  selector: 'zep-finalization', standalone: true, imports: [DatePipe, MatButtonModule, Feedback, Skeleton, Status, PdfViewer, WorkspaceIcon], changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl:'./finalization-panel.html', styleUrl:'./finalization-panel.scss'
})
export class FinalizationPanel {
  readonly envelopeId = input('');
  readonly revisionId = input('');
  readonly completionToken = input('');
  readonly state = new RequestState<CompletionLinkInfo | FinalizationStatus>();
  readonly action = new ActionState();
  readonly refresh = signal(0);
  readonly previewUrl = signal('');
  readonly previewPage = signal(1);
  readonly stages = [
    {id:'QUEUED',label:'Queued'}, {id:'REVISION_VALIDATED',label:'Revision checked'}, {id:'ASSETS_LOADED',label:'Evidence loaded'},
    {id:'SIGNED_PDF_RENDERED',label:'PDF generated'}, {id:'CERTIFICATE_RENDERED',label:'Certificate generated'},
    {id:'ARTIFACTS_UPLOADED',label:'Uploaded'}, {id:'ARTIFACTS_VERIFIED',label:'Storage verified'}, {id:'PUBLISHED',label:'Published'},
  ];
  private readonly key = new RequestKey();
  constructor() {
    let lastScope: string | undefined;
    effect(onCleanup => {
      const token = this.completionToken();
      const envelope = this.envelopeId();
      const revision = this.revisionId();
      this.refresh();
      const scope = token || envelope + '/' + revision;
      if (lastScope !== scope) { this.state.data.set(undefined); this.previewUrl.set(''); }
      lastScope = scope;
      if (!token && (!envelope || !revision)) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stopped = false;
      let attempt = 0;
      let inFlight = false;
      const read = async () => {
        if (inFlight) return;
        inFlight = true;
        await this.state.load(signal => token ? finalizationService.completionLinkInfo(token, signal)
          : finalizationService.status(envelope, revision, signal));
        inFlight = false;
        const result = this.state.data();
        if (!result || stopped || this.state.error()) return;
        schedule(result.finalizationStatus);
      };
      const schedule = (status: string) => {
        const delay = finalizationDelay(status, attempt++, document.hidden, !navigator.onLine);
        if (delay !== undefined) timer = setTimeout(() => {
          if (document.hidden || !navigator.onLine) { schedule(status); return; }
          void read();
        }, delay);
      };
      const resume = () => {
        const status = this.state.data()?.finalizationStatus;
        if (!document.hidden && navigator.onLine && status && finalizationDelay(status, attempt, false, false) !== undefined) {
          clearTimeout(timer); void read();
        }
      };
      window.addEventListener('online', resume);
      document.addEventListener('visibilitychange', resume);
      void read();
      onCleanup(() => {
        stopped = true; clearTimeout(timer); this.state.cancel();
        window.removeEventListener('online', resume);
        document.removeEventListener('visibilitychange', resume);
      });
    });
  }
  completionInfo() { const data = this.state.data(); return data && "title" in data ? data : undefined; }
  canDownloadAudit() { return !this.completionToken() || this.completionInfo()?.canDownloadAuditCertificate === true; }
  canRetry() { const data = this.state.data(); return !!data && "canRetry" in data && data.canRetry; }
  ready() { return this.state.data()?.signedDocumentAvailable === true; }
  stageIndex(stage: string) { return this.stages.findIndex(item=>item.id===stage); }
  stageLabel(stage: string) { return this.stages.find(item=>item.id===stage)?.label ?? 'Document processing'; }
  download(type: 'SIGNED_PDF' | 'AUDIT_CERTIFICATE', attachment = true) {
    return this.action.run(async () => {
      const token = this.completionToken();
      const grant = token ? await finalizationService.completionArtifactDownload(token,type,attachment) :
        type === 'SIGNED_PDF' ? await finalizationService.signedDownload(this.envelopeId(),this.revisionId(),attachment) :
          await finalizationService.certificateDownload(this.envelopeId(),this.revisionId(),true);
      const url = new URL(grant.url);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
        throw new Error('The API returned an invalid download URL.');
      }
      if (!attachment) { this.previewPage.set(1); this.previewUrl.set(url.href); return; }
      const link = document.createElement('a');
      link.href = url.href;
      link.rel = 'noopener noreferrer';
      link.referrerPolicy = 'no-referrer';
      link.click();
    });
  }
  retry() {
    return this.action.run(async () => {
      const revisionId = this.revisionId();
      await finalizationService.retry(this.envelopeId(), revisionId, this.key.get(revisionId));
      this.key.clear();
      this.refresh.update(value => value+1);
    });
  }
}
