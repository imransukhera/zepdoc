import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { WizardStepper } from '@/shared/wizard-stepper';
import { compactTemplateSteps, templateSteps } from '@/features/templates/open-template-wizard';
import { ActionState } from '@/shared/action-state';
import { confirm, Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { WorkspacePills } from '@/shared/workspace-pills';
import { RequestState } from '@/shared/request-state';
import { PdfViewer } from '@/features/documents/pdf-viewer';
import { fileService } from '@/features/files/file-service';
import { envelopeDetailService } from '@/features/envelopes/envelope-detail-service';
import { templatePreparationService } from '@/features/templates/template-preparation-service';
import { revisionService, CreatorSigningPreview } from '@/features/revisions/revision-service';
import { finalizationService } from '@/features/finalization/finalization-service';
import { FinalizationPanel } from '@/features/finalization/finalization-panel';
import type { DocumentFieldType, EnvelopeStatus, EnvelopeValidation } from '@/types/api';
import { normalizeRect, pagePoint } from './coordinates';
import { FieldSync, EditorField } from './sync';
import { recipientColor } from '@/features/recipients/colors';
import { FieldInput, fieldService } from './field-service';
import { fieldIconPaths, fieldPlacementCursor } from './field-icons';

const palette: DocumentFieldType[] = ['SIGNATURE','INITIALS','TEXT','TEXTAREA','NUMBER','DATE','CHECKBOX','RADIO','DROPDOWN','FULL_NAME','EMAIL','DATE_SIGNED'];
interface Preparation {
  title: string; currentRevisionId?: string | null; status?: EnvelopeStatus; url: string; readOnly: boolean;
  recipients: { id: string; name: string; role: string; colorIndex?: number | null }[];
}
const pickField = (field: EditorField): EditorField => {
  const { id, recipientId, type, label, placeholder, pageNumber, x, y, width, height, required, readOnly, valueSource, configuration, radioGroupId } = field;
  return { id, recipientId, type, label, placeholder, pageNumber, x, y, width, height, required, readOnly, valueSource, configuration, radioGroupId };
};
const precise = (number: number) => Math.round(number * 1000000) / 1000000;

@Component({
  standalone: true, imports: [RouterLink, ReactiveFormsModule, MatButtonModule, PdfViewer, Feedback, Skeleton, WorkspacePills, WizardStepper, FinalizationPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './editor.scss', templateUrl: './editor.html',
})
export class Editor {
  private readonly route = inject(ActivatedRoute).snapshot;
  readonly id = this.route.paramMap.get('id') ?? '';
  readonly isTemplate = this.route.data['template'] === true;
  readonly templateSetup = this.isTemplate && this.route.queryParamMap.get('setup') === '1';
  readonly templateSteps = templateSteps;
  readonly compactTemplateSteps = compactTemplateSteps;
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly fb = inject(NonNullableFormBuilder);
  readonly action = new ActionState();
  readonly propertyAction = new ActionState();
  readonly state = new RequestState<Preparation>();
  private readonly selectedView = signal<'prepare'|'preview'|'finalized'>('prepare');
  readonly lockedEnvelope = computed(() => {
    const status = this.state.data()?.status;
    return status !== undefined && status !== 'DRAFT';
  });
  readonly completed = computed(() => this.state.data()?.status === 'COMPLETED');
  readonly documentView = computed(() => {
    if (this.completed()) return 'finalized';
    const view = this.selectedView();
    return this.lockedEnvelope() && view === 'prepare' ? 'preview' : view;
  });
  readonly preview = new RequestState<CreatorSigningPreview & { url: string }>();
  private readonly finalizedAvailable = signal(false);
  readonly finalizedViewEnabled = computed(() => this.completed() || this.finalizedAvailable());
  readonly page = signal(1);
  readonly rotated = signal(false);
  readonly recipient = this.fb.control('');
  private readonly placementRecipient = toSignal(this.recipient.valueChanges, { initialValue: this.recipient.value });
  readonly type = signal<DocumentFieldType>('SIGNATURE');
  readonly fieldIconPaths = fieldIconPaths;
  readonly placementCursor = computed(() => {
    const recipient = this.placementRecipient();
    return this.editable && recipient ? fieldPlacementCursor(this.type(), this.color(recipient)) : null;
  });
  readonly palette = palette;
  readonly standardPalette: DocumentFieldType[] = ['SIGNATURE','INITIALS','TEXT','TEXTAREA','NUMBER','DATE','CHECKBOX','RADIO','DROPDOWN'];
  readonly autoFillPalette: DocumentFieldType[] = ['FULL_NAME','EMAIL','DATE_SIGNED'];
  readonly paletteMode = signal<'STANDARD'|'AUTO_FILL'>('STANDARD');
  activePalette() { return this.paletteMode() === 'STANDARD' ? this.standardPalette : this.autoFillPalette; }
  readonly selected = signal<string | undefined>(undefined);
  readonly sync = new FieldSync((version, operations, key) => this.isTemplate ?
    templatePreparationService.saveFields(this.id, version, operations, key) : fieldService.save(this.id, version, operations, key));
  readonly fields = computed(() => this.sync.fields().filter(field => field.pageNumber === this.page()));
  readonly position = signal<{ id: string; x: number; y: number; width: number; height: number } | undefined>(undefined);
  readonly validation = signal<EnvelopeValidation | undefined>(undefined);
  readonly properties = this.fb.group({
    label: '', placeholder: '', required: true, recipientId: '', prefill: false, prefilled: '',
    options: '', group: '', optionValue: '', min: '', max: '', step: '', pattern: '',
  });
  private pointer?: { id: number; field: EditorField; x: number; y: number; width: number; height: number; resize: boolean };
  private frame?: number;
  private nextPosition?: ReturnType<typeof normalizeRect>;
  private readonly online = () => this.sync.resume();

  constructor() {
    const destroy = inject(DestroyRef);
    window.addEventListener('online', this.online);
    destroy.onDestroy(() => {
      window.removeEventListener('online', this.online);
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      this.sync.destroy();
    });
    void this.load().then(() => {
      if (this.route.queryParamMap.get('view') === 'preview') this.showPreview();
      if (this.route.queryParamMap.get('view') === 'finalized') this.showFinalized();
    });
  }

  load() {
    this.selected.set(undefined);
    return this.state.load(async signal => {
      if (this.isTemplate) {
        const data = await templatePreparationService.get(this.id, signal);
        if (!data.document) throw new Error('Attach a verified PDF to this template first.');
        const grant = await fileService.downloadUrl(data.document.sourceAssetId);
        if (!signal.aborted) this.sync.reset(data.fields.map(pickField), data.template.structuralVersion);
        const recipients = data.recipients.map(person => ({ ...person, name: person.roleName }));
        this.recipient.setValue(recipients.find(person => person.role === 'SIGNER')?.id ?? '');
        return { title: data.template.name, url: grant.downloadUrl, readOnly: data.template.status === 'ARCHIVED', recipients };
      }
      const data = await envelopeDetailService.get(this.id, signal);
      if (data.status !== 'DRAFT') {
        if (!signal.aborted) this.sync.reset([], data.structuralVersion);
        if (data.currentRevisionId && data.status !== 'COMPLETED') void this.checkFinalized(data.currentRevisionId);
        return { title: data.title, currentRevisionId: data.currentRevisionId, status: data.status, url: '', readOnly: true, recipients: data.recipients };
      }
      if (!data.document) throw new Error('Attach a verified PDF to this envelope first.');
      const grant = await fileService.downloadUrl(data.document.sourceAssetId);
      if (!signal.aborted) this.sync.reset(data.document.fields.map(pickField), data.structuralVersion);
      this.recipient.setValue(data.recipients.find(person => person.role === 'SIGNER')?.id ?? '');
      if (data.currentRevisionId) void this.checkFinalized(data.currentRevisionId);
      return { title: data.title, currentRevisionId:data.currentRevisionId, url: grant.downloadUrl, readOnly: false, recipients: data.recipients };
    }).then(() => {
      if (this.documentView() === 'preview') this.showPreview();
    });
  }

  get back() { return this.isTemplate ? ['/templates', this.id] : ['/envelopes', this.id]; }
  displayPreviewValue(value: unknown) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
    return '';
  }
  showPrepare() { if (!this.lockedEnvelope()) this.selectedView.set('prepare'); }
  showPreview() {
    if (this.completed()) return;
    this.selectedView.set('preview');
    const revisionId = this.state.data()?.currentRevisionId;
    if (revisionId && !this.preview.data() && !this.preview.loading()) void this.loadPreview(revisionId);
  }
  showFinalized() {
    if (this.state.data()?.currentRevisionId && this.finalizedViewEnabled()) this.selectedView.set('finalized');
  }
  private loadPreview(revisionId: string) {
    return this.preview.load(async () => {
      const data = await revisionService.creatorSigningPreview(this.id, revisionId);
      if (!data.sourceAssetId) throw new Error('The issued source PDF is unavailable.');
      const grant = await fileService.downloadUrl(data.sourceAssetId);
      return { ...data, url: grant.downloadUrl };
    });
  }
  private async checkFinalized(revisionId: string) {
    try {
      const status = await finalizationService.status(this.id, revisionId);
      this.finalizedAvailable.set(status.signedDocumentAvailable);
    } catch {
      this.finalizedAvailable.set(false);
    }
  }
  get editable() { return !!this.state.data() && !this.state.data()?.readOnly && !this.rotated() && !this.sync.conflict(); }
  setPage(page: number) { this.selected.set(undefined); this.page.set(page); }
  name(type: DocumentFieldType) { return type.toLowerCase().replaceAll('_',' '); }
  recipientName(id: string) {
    return this.state.data()?.recipients.find(person => person.id === id)?.name ?? 'Recipient';
  }
  recipientInitials(id: string) {
    const name = this.recipientName(id).trim();
    const parts = name.split(/\s+/).filter(Boolean);
    return (parts.length > 1 ? parts[0][0] + parts.at(-1)![0] : name.slice(0, 2)).toUpperCase();
  }
  color(id: string) {
    const person = this.state.data()?.recipients.find(item => item.id === id);
    return recipientColor(person?.colorIndex);
  }
  geometry(field: EditorField) {
    const current = this.position();
    return current?.id === field.id ? current : field;
  }
  dragStart(event: DragEvent, type: DocumentFieldType) { this.type.set(type); event.dataTransfer?.setData('text/plain', type); }
  place(event: MouseEvent) {
    if (event.target !== event.currentTarget) return;
    const point = pagePoint((event.currentTarget as HTMLElement).getBoundingClientRect(), event.clientX, event.clientY);
    this.add(point.x, point.y);
  }
  drop(event: DragEvent) {
    event.preventDefault();
    const type = event.dataTransfer?.getData('text/plain') as DocumentFieldType;
    if (!palette.includes(type)) return;
    this.type.set(type);
    const point = pagePoint((event.currentTarget as HTMLElement).getBoundingClientRect(), event.clientX, event.clientY);
    this.add(point.x, point.y);
  }
  add(x = 0.12, y = 0.12) {
    const recipientId = this.recipient.value;
    if (!this.editable || !recipientId) return;
    const type = this.type();
    const id = crypto.randomUUID();
    const radioGroupId = type === 'RADIO' ? crypto.randomUUID() : null;
    const field: FieldInput = { recipientId, type, pageNumber: this.page(), ...normalizeRect({ x,y,width:0.23,height:0.065 }),
      label: null, placeholder: null, required: true, readOnly: type === 'DATE_SIGNED',
      valueSource: type === 'DATE_SIGNED' ? 'SYSTEM' : 'MANUAL', radioGroupId,
      configuration: type === 'RADIO' ? { optionValue: 'option-1' } :
        type === 'DROPDOWN' ? { options: [{ value: 'option-1', label: 'Option 1' }, { value: 'option-2', label: 'Option 2' }] } : null };
    const next = this.withPrecision(field);
    this.sync.enqueue({ operation: 'CREATE', clientId: id, field: next });
    if (radioGroupId) this.sync.enqueue({ operation: 'CREATE', clientId: crypto.randomUUID(),
      field: this.withPrecision({ ...field, ...normalizeRect({ ...field, y: field.y + .085 <= .935 ? field.y + .085 : Math.max(0, field.y - .085) }),
        configuration: { optionValue: 'option-2' } }) });
    this.select({ ...next, id });
  }
  select(field: EditorField) {
    if (this.selected() === field.id) return;
    this.propertyAction.error.set('');
    this.selected.set(field.id);
    const cfg = field.configuration ?? {};
    const value = (key: string) => cfg[key] == null ? '' : String(cfg[key]);
    const options = Array.isArray(cfg['options']) ? (cfg['options'] as { label: string; value: string }[]).map(item => item.label + ' | ' + item.value).join('\n') : '';
    this.properties.reset({ label: field.label ?? '', placeholder: field.placeholder ?? '', required: field.required,
      recipientId: field.recipientId, prefill: field.valueSource === 'PREFILLED', prefilled: value('prefilledValue'), options,
      group: field.radioGroupId ?? '', optionValue: value('optionValue'), min: value(field.type === 'TEXT' || field.type === 'TEXTAREA' ? 'minLength' : 'minimum'),
      max: value(field.type === 'TEXT' || field.type === 'TEXTAREA' ? 'maxLength' : 'maximum'), step: value('step'), pattern: value('pattern') });
  }
  prefillable(type: DocumentFieldType) { return ['TEXT','TEXTAREA','NUMBER','DATE','CHECKBOX','RADIO','DROPDOWN'].includes(type); }
  saveProperties(field: EditorField) {
    return this.propertyAction.run(async () => {
      if (!this.editable) return;
      const data = this.properties.getRawValue();
      const config = { ...field.configuration };
      for (const key of ['prefilledValue','minLength','maxLength','minimum','maximum','step','pattern']) delete config[key];
      const text = field.type === 'TEXT' || field.type === 'TEXTAREA';
      if (text || field.type === 'NUMBER' || field.type === 'DATE') {
        const setBound = (key: string, value: string) => {
          if (!value.trim()) return;
          const parsed = field.type === 'DATE' ? value : Number(value);
          if (typeof parsed === 'number' && !Number.isFinite(parsed)) throw new Error('Enter a valid numeric bound.');
          config[key] = parsed;
        };
        setBound(text ? 'minLength' : 'minimum', data.min); setBound(text ? 'maxLength' : 'maximum', data.max);
        if (field.type === 'NUMBER') setBound('step', data.step);
        if (text && data.pattern) config['pattern'] = data.pattern;
      }
      if (field.type === 'DROPDOWN') {
        const options = data.options.split(/\r?\n/).filter(line => line.trim()).map(line => {
          const [label, value = label] = line.split('|'); return { label: label.trim(), value: value.trim() };
        });
        if (options.length < 2 || options.some(option => !option.label || !option.value) ||
          new Set(options.map(option => option.value)).size !== options.length) throw new Error('Enter at least two distinct dropdown options.');
        config['options'] = options;
      }
      if (field.type === 'RADIO') {
        if (!data.group.trim() || !data.optionValue.trim()) throw new Error('Enter a radio group and option value.');
        config['optionValue'] = data.optionValue.trim();
      }
      if (data.prefill) {
        if (!data.prefilled.trim()) throw new Error('Enter the prefilled value.');
        if (field.type === 'CHECKBOX' && !['true','false'].includes(data.prefilled.trim())) throw new Error('Enter true or false for the checkbox.');
        config['prefilledValue'] = field.type === 'CHECKBOX' ? data.prefilled.trim() === 'true' :
          field.type === 'NUMBER' ? Number(data.prefilled) : data.prefilled;
        if (field.type === 'NUMBER' && !Number.isFinite(config['prefilledValue'])) throw new Error('Enter a valid prefilled number.');
      }
      const valueSource = field.valueSource === 'SYSTEM' ? 'SYSTEM' : data.prefill ? 'PREFILLED' : 'MANUAL';
      const next = { ...field, recipientId: data.recipientId, label: data.label.trim() || null,
        placeholder: data.placeholder.trim() || null, required: data.required, valueSource, readOnly: valueSource !== 'MANUAL',
        radioGroupId: field.type === 'RADIO' ? data.group.trim() : null, configuration: Object.keys(config).length ? config : null } satisfies EditorField;
      this.sync.enqueue({ operation: 'UPDATE', field: next });
      this.properties.markAsPristine();
    });
  }
  duplicate(field: EditorField) {
    if (!this.editable || field.type === 'RADIO') return;
    const { id: _oldId, ...source } = field;
    const id = crypto.randomUUID();
    const next = this.withPrecision({ ...source, ...normalizeRect({ ...source, x: source.x + .025, y: source.y + .025 }) });
    this.sync.enqueue({ operation: 'CREATE', clientId: id, field: next });
    this.select({ ...next, id });
  }
  remove(field: EditorField) {
    if (!this.editable) return;
    this.sync.enqueue({ operation: 'DELETE', id: field.id });
    this.selected.set(undefined);
  }
  closeProperties() { this.selected.set(undefined); }
  down(event: PointerEvent, field: EditorField, resize = false) {
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0) return;
    this.select(field);
    if (!this.editable) return;
    const element = event.currentTarget as HTMLElement;
    const overlay = resize ? element.parentElement?.parentElement : element.parentElement;
    if (!overlay) return;
    const rect = overlay.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, field, width: rect.width, height: rect.height, resize };
    this.nextPosition = undefined;
    element.setPointerCapture(event.pointerId);
  }
  move(event: PointerEvent) {
    const pointer = this.pointer;
    if (event.pointerId !== pointer?.id) return;
    event.stopPropagation();
    const dx = (event.clientX - pointer.x) / pointer.width;
    const dy = (event.clientY - pointer.y) / pointer.height;
    if (!this.nextPosition && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 3) return;
    const { field } = pointer;
    this.nextPosition = normalizeRect(pointer.resize ? { ...field, width: Math.min(1 - field.x, field.width + dx),
      height: Math.min(1 - field.y, field.height + dy) } : { ...field, x: field.x+dx, y:field.y+dy });
    if (this.frame === undefined) this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      if (this.nextPosition) this.position.set({ id: field.id, ...this.nextPosition });
    });
  }
  up(event: PointerEvent) {
    const pointer = this.pointer;
    if (event.pointerId !== pointer?.id) return;
    event.stopPropagation();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    if (this.nextPosition && event.type === 'pointerup' && this.editable) {
      const current = this.fields().find(field => field.id === pointer.field.id);
      if (current) {
        const field = this.withPrecision({ ...current, ...this.nextPosition });
        this.sync.enqueue({ operation: 'UPDATE', field });
      }
    }
    this.pointer = undefined;
    this.nextPosition = undefined;
    this.position.set(undefined);
  }
  private withPrecision<T extends FieldInput>(field: T): T {
    const width = precise(field.width); const height = precise(field.height);
    return { ...field, width, height, x: precise(Math.min(field.x, 1-width)), y: precise(Math.min(field.y, 1-height)) };
  }
  save() { return this.action.run(() => this.sync.flush()); }
  review() {
    return this.action.run(async () => {
      await this.sync.flush();
      if (this.templateSetup) await this.router.navigate(['/templates', this.id, 'review']);
      else if (this.isTemplate) this.validation.set(await (await import('@/features/templates/template-service')).templateService.validate(this.id));
      else await this.router.navigate(['/envelopes',this.id], { queryParams: { review: '1' } });
    });
  }
  reload() {
    return this.action.run(async () => {
      if (this.sync.pending() && !await confirm(this.dialog,'Discard pending changes','Reload the latest working configuration and discard pending local changes?','Discard and reload')) return;
      if (!this.sync.saving()) await this.load();
    });
  }
  async canLeave() {
    if (!this.sync.pending()) return true;
    try { await this.sync.flush(); return true; }
    catch { return confirm(this.dialog, 'Leave preparation?', 'Pending field changes could not be saved. Leaving will discard your local pending changes.', 'Leave preparation'); }
  }
  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) { if (this.sync.pending()) { event.preventDefault(); event.returnValue = ''; } }
}
