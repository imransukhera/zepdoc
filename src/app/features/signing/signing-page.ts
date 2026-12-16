import { DatePipe, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal, TemplateRef, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ApiError, errorMessage } from '@/core/api-error';
import { Connectivity } from '@/core/connectivity';
import { ThemeToggle } from '@/shared/ui';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { FieldSaveScheduler } from '@/features/fields/field-operation-queue';
import { ActionState, RequestKey } from '@/shared/action-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Brand } from '@/layouts/layouts';
import { PdfViewer } from '@/features/documents/pdf-viewer';
import { FinalizationPanel } from '@/features/finalization/finalization-panel';
import { createSigningService, SigningCompletion, SigningContext, SigningField } from './signing-service';
import { canFill, displayedValue, fieldComplete, fieldError, fieldLabel, fieldOptions, fieldProgress, FieldDraft, SignatureAppearance, initialDraft, isSignature, toUpdate } from './signing-values';
import { SignatureDialog } from './signature-dialog';

@Component({
  standalone: true, imports: [DatePipe, FormsModule, MatButtonModule, MatDialogModule, Brand, PdfViewer, Feedback, Status, FinalizationPanel, ThemeToggle, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './signing-page.html',
  styleUrl: './signing-page.scss'
})
export class SigningPage {
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly location = inject(Location);
  private readonly dialog = inject(MatDialog);
  private readonly service = createSigningService();
  readonly connectivity = inject(Connectivity);
  private readonly localPreviews = new Set<string>();
  private readonly scheduler = new FieldSaveScheduler();
  private batch?: { snapshots: Map<string,FieldDraft>; updates: ReturnType<typeof toUpdate>[]; key:string };
  private pendingWrite?: Promise<void>;
  private readonly reviewDialog = viewChild<TemplateRef<unknown>>('reviewDialog');
  private confirmation?: MatDialogRef<unknown>;
  readonly saving = signal(false);
  readonly saveError = signal('');
  readonly submitted = signal<{title:string;recipient:string;revision:number;approval:boolean} | undefined>(undefined);
  private readonly saveKey = new RequestKey();
  private readonly submitKey = new RequestKey();
  private readonly approveKey = new RequestKey();
  private readonly declineKey = new RequestKey();
  private token = this.route.paramMap.get('invitationToken') ?? '';
  private destroyed = false;
  readonly action = new ActionState();
  readonly context = signal<SigningContext | undefined>(undefined);
  readonly fields = signal<SigningField[]>([]);
  readonly drafts = signal<Record<string, FieldDraft>>({});
  readonly dirty = signal<ReadonlySet<string>>(new Set());
  readonly reviewed = signal(false);
  readonly validationIssues = signal<string[]>([]);
  readonly result = signal<SigningCompletion | undefined>(undefined);
  readonly ended = signal(false);
  readonly url = signal('');
  readonly pdfError = signal('');
  readonly page = signal(1);
  readonly activeField = signal<string | undefined>(undefined);
  readonly visible = computed(() => this.fields().filter(field => field.pageNumber === this.page()));
  readonly progress = computed(() => fieldProgress(this.fields(),this.drafts()));
  readonly assigned = computed(() => this.fields().filter(field => field.assignedToViewer === true)
    .sort((a,b) => a.pageNumber - b.pageNumber || a.y - b.y || a.x - b.x));
  readonly selected = computed(() => this.assigned().find(field=>field.fieldId === this.activeField()));
  readonly percent = computed(() => {
    const progress = this.progress();
    return progress.total ? Math.round(progress.completed * 100 / progress.total) : 0;
  });
  readonly isComplete = fieldComplete;
  readonly canFill = canFill;
  readonly fieldLabel = fieldLabel;
  readonly fieldOptions = fieldOptions;
  readonly isSignature = isSignature;
  readonly displayedValue = displayedValue;
  readonly fieldError = fieldError;
  consent = false;
  intention = false;
  declineReason = '';

  constructor() {
    window.addEventListener('online',this.resume);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online',this.resume);
      this.scheduler.cancel();
      this.confirmation?.close();
      this.destroyed = true;
      this.service.clear();
      this.drafts.set({}); this.fields.set([]); this.url.set(''); this.token = '';
    });
    if (this.token) void this.open();
  }
  get hasInvite() { return !!this.token; }
  open() {
    return this.run(async () => {
      if (this.token) {
        await this.service.exchange(this.token);
        if (this.destroyed) { this.service.clear(); return; }
        this.token = '';
        this.location.replaceState('/sign');
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await this.load();
          return;
        } catch (error) {
          if (attempt === 0 && error instanceof ApiError && (error.status === 500 || error.status === 502 || error.status === 503)) {
            await new Promise(resolve => setTimeout(resolve, 500));
            continue;
          }
          throw error;
        }
      }
    });
  }
  private async load() {
    const context = await this.service.context();
    if (this.destroyed) return;
    this.context.set(context);
    if (!context.permissions.canView || (context.consentRequired && !context.consentAccepted)) return;
    const fields = await this.service.fields();
    if (this.destroyed) return;
    this.fields.set(fields);
    this.drafts.set(Object.fromEntries(fields.map(field => [field.fieldId, initialDraft(field)])));
    this.dirty.set(new Set());
    this.activeField.set(this.assigned().find(field => this.editable(field))?.fieldId ?? this.assigned()[0]?.fieldId);
    const initial = this.selected();
    if(initial) this.page.set(initial.pageNumber);
    await this.loadDocument();
  }
  async loadDocument() {
    if (this.destroyed) return;
    this.pdfError.set('');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const document = await this.service.documentDownloadUrl();
        if (!this.destroyed) this.url.set(document.downloadUrl);
        return;
      } catch (error) {
        if (attempt === 0 && error instanceof ApiError && [500,502,503].includes(error.status ?? 0)) {
          await new Promise(resolve => setTimeout(resolve, 500));
          continue;
        }
        this.url.set('');
        this.pdfError.set(errorMessage(error));
        return;
      }
    }
  }
  acceptConsent() {
    return this.run(async () => { if (this.consent) { await this.service.consent(); await this.load(); } });
  }
  editable(field: SigningField) {
    const context = this.context();
    return !!context?.permissions.canEditDraftFields && (!context.consentRequired || context.consentAccepted) && canFill(field);
  }
  change(field: SigningField, input: FieldDraft['input']) {
    if (!this.editable(field) || this.action.busy()) return;
    const changed = [field.fieldId];
    const next = { ...this.drafts(), [field.fieldId]: { input } };
    if (field.type === 'RADIO' && field.radioGroupId && input !== null) {
      for (const sibling of this.fields()) {
        if (sibling.fieldId !== field.fieldId && sibling.radioGroupId === field.radioGroupId && this.editable(sibling) && next[sibling.fieldId]?.input != null) {
          next[sibling.fieldId] = { input: null }; changed.push(sibling.fieldId);
        }
      }
    }
    this.drafts.set(next);
    this.dirty.update(ids => new Set([...ids,...changed]));
    this.reviewed.set(false);
    if(['TEXT','TEXTAREA','NUMBER','FULL_NAME','EMAIL'].includes(field.type)) this.scheduler.schedule(() => void this.autoSave());
    else void this.autoSave();
  }
  async adopt(field: SigningField) {
    if (!this.editable(field) || this.action.busy()) return;
    const modal = this.dialog.open<SignatureDialog, unknown, SignatureAppearance>(SignatureDialog,{
      data: { field, name: this.context()?.recipient.name ?? '', service: this.service },
      width: '620px',
    });
    const signature = await firstValueFrom(modal.afterClosed());
    if (!signature) return;
    const preview = signature.previewUrl;
    if (this.destroyed || !this.editable(field)) {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
      return;
    }
    if(preview?.startsWith('blob:')) this.localPreviews.add(preview);
    this.drafts.update(draft => ({ ...draft, [field.fieldId]: { input:null, signature } }));
    this.dirty.update(ids => new Set([...ids,field.fieldId]));
    this.reviewed.set(false);
    void this.autoSave();
  }
  clearSignature(field:SigningField) {
    if(!isSignature(field) || !this.editable(field)) return;
    this.change(field,null);
  }
  focus(field: SigningField, moveFocus = true) {
    if(!field.assignedToViewer) return;
    this.activeField.set(field.fieldId);
    this.page.set(field.pageNumber);
    if(moveFocus) requestAnimationFrame(() => {
      document.getElementById('sign-control-'+field.fieldId)?.focus({preventScroll:true});
      this.reveal(field.pageNumber);
    });
  }
  reveal(page:number) {
    const selected = this.selected();
    if(selected?.pageNumber !== page) return;
    requestAnimationFrame(() => {
      document.getElementById('sign-overlay-'+selected.fieldId)?.scrollIntoView({block:'nearest',inline:'nearest'});
    });
  }
  private revokePreviews() {
    for(const url of this.localPreviews) URL.revokeObjectURL(url);
    this.localPreviews.clear();
  }
  previousField() {
    const index = this.assigned().findIndex(field => field.fieldId === this.activeField());
    const field = this.assigned()[index-1];
    if(field) this.focus(field);
  }
  nextRequired() {
    const missing = this.progress().missing;
    const ordered = this.assigned();
    const current = ordered.findIndex(field => field.fieldId === this.activeField());
    const next = ordered.slice(current+1).find(field => missing.includes(field)) ?? missing[0];
    if(next) this.focus(next);
  }
  private readonly resume = () => { if(this.dirty().size) void this.autoSave(); };
  private async autoSave() {
    if(this.destroyed || !this.connectivity.online() || !this.dirty().size) return;
    try { await this.persist(false); } catch { /* The status line retains the error and the pending batch. */ }
  }
  private async persist(strict = true) {
    this.scheduler.cancel();
    if(this.pendingWrite) await this.pendingWrite;
    if(this.destroyed) return;
    if(strict) {
      const invalid = this.fields().find(field=>this.dirty().has(field.fieldId) && this.editable(field) && fieldError(field,this.drafts()[field.fieldId]));
      if(invalid) {
        this.focus(invalid);
        throw new Error(fieldLabel(invalid) + '. ' + fieldError(invalid,this.drafts()[invalid.fieldId]));
      }
    }
    if(this.pendingWrite) return this.pendingWrite;
    this.pendingWrite = this.drain().finally(() => { this.pendingWrite = undefined; });
    return this.pendingWrite;
  }
  private async drain() {
    this.saving.set(true); this.saveError.set('');
    try {
      while(!this.destroyed && this.context() && this.dirty().size) {
        if(!this.batch) {
          const drafts = this.drafts();
          const toSave = this.assigned().filter(field => this.dirty().has(field.fieldId) && this.editable(field) && !fieldError(field,drafts[field.fieldId])).slice(0,500);
          if(!toSave.length) return;
          const snapshots = new Map(toSave.map(field => [field.fieldId,drafts[field.fieldId]]));
          const updates = toSave.map(field => toUpdate(field,drafts[field.fieldId]));
          this.batch = {snapshots,updates,key:this.saveKey.get(updates)};
        }
        const batch = this.batch;
        await this.service.saveFields(batch.updates,batch.key);
        if(this.destroyed || !this.context()) return;
        const current = this.drafts();
        this.dirty.update(ids => new Set([...ids].filter(id => batch.snapshots.get(id) !== current[id])));
        this.batch = undefined;
        this.saveKey.clear();
      }
    } catch(error) {
      if(error instanceof ApiError && (error.authenticationFailure || error.status === 410)) { this.clear(); this.ended.set(true); }
      if(error instanceof ApiError && (error.status === 400 || error.status === 422)) { this.batch = undefined; this.saveKey.clear(); }
      this.saveError.set(errorMessage(error));
      throw error;
    } finally { this.saving.set(false); }
  }
  save() { return this.run(() => this.persist()); }
  review(approval=false) {
    const template = this.reviewDialog();
    if (!template) return;
    return this.run(async () => {
      this.reviewed.set(false);
      this.intention = false;
      await this.persist();
      if(!approval) {
        const validation = await this.service.validate();
        this.validationIssues.set(validation.errors.map(error => error.message));
        if(!validation.valid) {
          const field = this.fields().find(item => item.fieldId === validation.errors[0]?.fieldId);
          if(field) this.focus(field);
          return;
        }
        this.reviewed.set(true);
      }
      this.confirmation = this.dialog.open(template,{width:'560px'});
      void firstValueFrom(this.confirmation.afterClosed()).then(() => { this.confirmation = undefined; });
    });
  }
  submit(approval = false) {
    return this.run(async () => {
      const context = this.context();
      if (!this.intention || !context) return;
      if (approval ? !context.permissions.canApprove : !context.permissions.canSubmit || !this.reviewed()) return;
      const result = approval ? await this.service.approve(this.approveKey.get()) : await this.service.submit(this.submitKey.get());
      this.submitted.set({title:context.title,recipient:context.recipient.name,revision:context.revisionNumber,approval});
      this.confirmation?.close();
      this.clear();
      this.result.set(result);
    });
  }
  decline() {
    return this.run(async () => {
      if (!this.context()?.permissions.canDecline || !await confirm(this.dialog,'Decline this request','The sender will be able to see that you declined.','Decline')) return;
      await this.service.decline(this.declineReason, this.declineKey.get(this.declineReason));
      this.clear(); this.ended.set(true);
    });
  }
  end() {
    return this.run(async () => {
      if (this.dirty().size && !await confirm(this.dialog,'End signing session','Unsaved field values will be discarded.','End session')) return;
      try { await this.service.endSession(); } finally { this.clear(); this.ended.set(true); }
    });
  }
  private run(action: () => Promise<unknown>) {
    return this.action.run(async () => {
      try {
        await action();
      } catch (error) {
        if (error instanceof ApiError && (error.authenticationFailure || error.status === 410) && this.context()) {
          this.clear();
          this.ended.set(true);
        }
        throw error;
      }
    });
  }
  private clear() {
    this.scheduler.cancel(); this.batch = undefined; this.revokePreviews();
    this.service.clear(); this.fields.set([]); this.drafts.set({}); this.dirty.set(new Set());
    this.context.set(undefined); this.url.set(''); this.token = '';
  }
  async canLeave() {
    if (this.action.busy()) return false;
    if (this.dirty().size && !await confirm(this.dialog,'Leave signing?','Unsaved field values will be discarded.','Leave signing')) return false;
    this.service.clear(); return true;
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(event: BeforeUnloadEvent) { if (this.dirty().size) { event.preventDefault(); event.returnValue = ''; } }
}
