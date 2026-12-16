import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { Cursor } from '@/shared/cursor';
import { RequestState } from '@/shared/request-state';
import { Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { WorkspacePills } from '@/shared/workspace-pills';
import { PdfViewer } from '@/features/documents/pdf-viewer';
import { fileService } from '@/features/files/file-service';
import { FinalizationPanel } from '@/features/finalization/finalization-panel';
import { finalizationService, FinalizationStatus } from '@/features/finalization/finalization-service';
import { CreatorSigningPreview, invitationStatusLabel, RevisionDetail, revisionService } from './revision-service';

type RevisionMode = 'preview' | 'finalized';

@Component({
  standalone: true,
  imports: [RouterLink, MatButtonModule, Feedback, Skeleton, WorkspacePills, PdfViewer, FinalizationPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './revisions-page.scss',
  template: `
    <div class="revision-shell">
      <header class="revision-topbar">
        <div class="revision-heading">
          <a class="revision-back" [routerLink]="['/envelopes',id]" aria-label="Back to envelope overview">&#8592;</a>
          <div><span>Document views</span><h1>{{ detail.data()?.revisionNumber ? 'Revision ' + detail.data()?.revisionNumber : 'Issued document' }}</h1></div>
        </div>
        @if(list.data(); as result) {
          <label class="revision-picker"><span class="sr-only">Select revision</span>
            <select [value]="detail.data()?.id || ''" (change)="open($any($event.target).value)">
              @for(item of result.items; track item.id) { <option [value]="item.id">Revision {{item.revisionNumber}}</option> }
            </select>
          </label>
        }
      </header>

      <nav workspacePills class="revision-tabs" aria-label="Document views">
        <button type="button" [class.active]="mode() === 'preview'" [attr.aria-current]="mode() === 'preview' ? 'page' : null" (click)="showPreview()">Live signing preview</button>
        <button type="button" [class.active]="mode() === 'finalized'" [disabled]="!finalizedAvailable()" [attr.title]="finalizedAvailable() ? 'Show finalized document' : 'Available after signing and finalization complete'" (click)="showFinalized()">Finalized document</button>
      </nav>

      <zep-feedback [error]="list.error() || detail.error() || preview.error() || finalization.error()"/>
      @if (mode() === 'preview' && !preview.data() && (list.loading() || detail.loading() || preview.loading())) {
        <zep-skeleton layout="document" label="Loading revision preview" class="panel"/>
      }

      @if(mode() === 'preview') {
        @if(preview.data(); as source) {
          <section class="revision-preview" aria-label="Live signing preview">
            <div class="preview-status">
              <div class="preview-status-title"><span class="live-dot"></span><strong>Live signing preview</strong></div>
              <div class="recipient-statuses">
                @for(person of source.recipients; track person.recipientId) {
                  <span class="recipient-status" [class.complete]="person.status === 'COMPLETED'">{{person.name}} · {{person.status}}</span>
                }
              </div>
            </div>
            <zep-pdf-viewer [url]="source.url" [page]="page()" (pageChange)="page.set($event)">
              @for(field of source.fields; track field.fieldId) {
                @if(field.pageNumber === page()) {
                  <span class="revision-field" [class.submitted]="!!field.submittedAt" [class.signature-field]="field.type === 'SIGNATURE' || field.type === 'INITIALS'"
                    [style.left.%]="field.x*100" [style.top.%]="field.y*100" [style.width.%]="field.width*100" [style.height.%]="field.height*100">
                    @if(field.submittedAt && field.signaturePreviewUrl) { <img [src]="field.signaturePreviewUrl" [alt]="field.label || field.type"> }
                    @else if(field.submittedAt) { {{ field.signatureText || display(field.value) || field.label || field.type }} }
                    @else { <span class="pending-field">{{ field.label || field.type }}</span> }
                  </span>
                }
              }
            </zep-pdf-viewer>
          </section>
        }
      } @else if(detail.data(); as revision) {
        <section class="revision-finalized" aria-label="Finalized document">
          <zep-finalization [envelopeId]="id" [revisionId]="revision.id"/>
        </section>
      }
    </div>`,
})
export class RevisionsPage {
  private readonly route = inject(ActivatedRoute).snapshot;
  readonly id = this.route.paramMap.get('id') ?? '';
  readonly cursor = new Cursor();
  readonly list = new RequestState<Awaited<ReturnType<typeof revisionService.list>>>();
  readonly detail = new RequestState<RevisionDetail>();
  readonly preview = new RequestState<CreatorSigningPreview & { url: string }>();
  readonly finalization = new RequestState<FinalizationStatus>();
  readonly page = signal(1);
  readonly mode = signal<RevisionMode>('preview');
  readonly finalizedAvailable = signal(false);
  readonly invitation = invitationStatusLabel;

  constructor() {
    void this.load();
    const selected = this.route.queryParamMap.get('revision');
    if (selected) {
      void this.open(selected).then(() => this.showPreview());
    } else {
      void this.list.load(() => revisionService.list(this.id, 20)).then(() => {
        const current = this.list.data()?.items.find(item => item.isCurrent) ?? this.list.data()?.items[0];
        if (current) void this.open(current.id).then(() => this.showPreview());
      });
    }
  }

  load() { return this.list.load(() => revisionService.list(this.id, 20, this.cursor.current)); }
  move(next: boolean) {
    if (next) this.cursor.next(this.list.data()?.pageInfo.endCursor); else this.cursor.previous();
    return this.load();
  }
  open(revisionId: string) {
    this.preview.data.set(undefined);
    this.finalizedAvailable.set(false);
    return this.detail.load(signal => revisionService.get(this.id, revisionId, signal)).then(() => {
      void this.loadFinalization(revisionId);
    });
  }
  showPreview() {
    this.mode.set('preview');
    const revisionId = this.detail.data()?.id;
    if (revisionId && !this.preview.data()) void this.loadPreview(revisionId);
  }
  showFinalized() {
    if (!this.finalizedAvailable()) return;
    this.mode.set('finalized');
  }
  loadPreview(revisionId: string) {
    this.page.set(1);
    return this.preview.load(async () => {
      const data = await revisionService.creatorSigningPreview(this.id, revisionId);
      if (!data.sourceAssetId) throw new Error('The issued source PDF is unavailable.');
      const grant = await fileService.downloadUrl(data.sourceAssetId);
      return { ...data, url: grant.downloadUrl };
    });
  }
  loadFinalization(revisionId: string) {
    return this.finalization.load(signal => finalizationService.status(this.id, revisionId, signal)).then(() => {
      this.finalizedAvailable.set(this.finalization.data()?.signedDocumentAvailable === true);
    });
  }
  display(value: unknown) {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
  }
}
