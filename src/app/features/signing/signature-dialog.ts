import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ActionState, RequestKey } from '@/shared/action-state';
import { Feedback } from '@/shared/ui';
import type { createSigningService, SignatureMethod, SigningField } from './signing-service';
import type { SignatureAppearance } from './signing-values';

const styles = [
  { id: 'SCRIPT_1', label: 'Flowing', font: 'Zep Allura' }, { id: 'SCRIPT_2', label: 'Classic', font: 'Zep Great Vibes' },
  { id: 'SCRIPT_3', label: 'Casual', font: 'Zep Kaushan' }, { id: 'SCRIPT_4', label: 'Bold', font: 'Zep Pacifico' },
];
function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('The image could not be prepared.')), 'image/png'));
}

@Component({
  standalone: true, imports: [FormsModule, MatButtonModule, MatDialogModule, Feedback], changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`canvas { width: 100%; background:#fff; border:1px solid var(--line); border-radius: 9px; touch-action:none; } .sample { display:block; font-size:1.5rem; max-width:100%; overflow-wrap:anywhere; } .signature-styles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}.signature-styles button{min-height:70px}.signature-styles button[aria-pressed=true]{background:var(--accent)}.upload-preview{max-width:100%;height:100px;object-fit:contain;background:white;border-radius:8px;}`],
  template: `<h2 mat-dialog-title>{{ data.field.type === 'INITIALS' ? 'Adopt initials' : 'Adopt signature' }}</h2>
    <mat-dialog-content class="stack">
      <nav class="segmented-nav" aria-label="Signature method">
        <button type="button" [attr.aria-pressed]="method === 'TYPED'" (click)="choose('TYPED')">Type</button>
        <button type="button" [attr.aria-pressed]="method === 'DRAWN'" (click)="choose('DRAWN')">Draw</button>
        <button type="button" [attr.aria-pressed]="method === 'UPLOADED'" (click)="choose('UPLOADED')">Upload</button>
      </nav>
      @switch (method) {
        @case ('TYPED') {
          <label class="field">Signature text<input [(ngModel)]="text" (ngModelChange)="changed()" maxlength="200"></label>
          <div class="signature-styles">
          @for(style of styles;track style.id){
            <button mat-stroked-button [attr.aria-pressed]="styleId === style.id" (click)="styleId = style.id; changed()">
              <span class="sample" [style.font-family]="style.font">{{text || 'Your signature'}}</span><small>{{style.label}}</small>
            </button>
          }
          </div>
        }
        @case ('DRAWN') {
          <canvas #pad width="850" height="230" aria-label="Draw with a pointer, or choose Type or Upload for keyboard input"
            (pointerdown)="start($event)" (pointermove)="draw($event)" (pointerup)="stop()" (pointercancel)="stop()"></canvas>
          <div><button mat-stroked-button (click)="clear()">Clear drawing</button></div>
        }
        @case ('UPLOADED') {
          <label class="field">Signature image<input type="file" accept="image/png,image/jpeg,image/webp" (change)="select($event)"></label>
          @if(preview()){<img class="upload-preview" [src]="preview()" alt="Selected signature image">}
        }
      }
      <label><input type="checkbox" [(ngModel)]="accepted"> I adopt this mark as my electronic {{ data.field.type === 'INITIALS' ? 'initials' : 'signature' }}.</label>
      <zep-feedback [error]="action.error()" [loading]="action.busy()"/>
    </mat-dialog-content><mat-dialog-actions align="end">
      <button mat-button mat-dialog-close [disabled]="action.busy()">Cancel</button>
      <button mat-flat-button (click)="adopt()" [disabled]="!accepted || action.busy()">Use this signature</button>
    </mat-dialog-actions>`
})
export class SignatureDialog {
  readonly data: { field: SigningField; name: string; service: ReturnType<typeof createSigningService> } = inject(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialogRef<SignatureDialog, SignatureAppearance>);
  private readonly pad = viewChild<ElementRef<HTMLCanvasElement>>('pad');
  readonly action = new ActionState();
  readonly styles = styles;
  private readonly key = new RequestKey();
  private readonly marked = signal(false);
  private last?: { x:number; y:number };
  private file?: File;
  private assetId?: string;
  private evidenceImage?: Blob;
  readonly preview = signal('');
  constructor(){ inject(DestroyRef).onDestroy(() => this.removePreview()); }
  method: SignatureMethod = 'TYPED';
  text = this.data.field.type === 'INITIALS' ? this.data.name.trim().split(/\s+/).map(word => word[0]).join('').slice(0,10) : this.data.name;
  styleId = styles[0].id;
  accepted = false;
  get font() { return styles.find(style => style.id === this.styleId)?.font ?? styles[0].font; }
  choose(method:SignatureMethod) {
    if(this.method===method || this.action.busy()) return;
    this.method=method;this.marked.set(false);this.file=undefined;this.removePreview();this.changed();
  }
  private removePreview() { const url=this.preview();if(url) URL.revokeObjectURL(url);this.preview.set(''); }
  changed() { this.assetId = undefined; this.evidenceImage = undefined; this.accepted = false; this.key.clear(); }
  select(event: Event) {
    this.file = (event.target as HTMLInputElement).files?.[0];
    this.removePreview();
    if(this.file && ['image/png','image/jpeg','image/webp'].includes(this.file.type) && this.file.size <= 10*1024*1024) this.preview.set(URL.createObjectURL(this.file));
    this.changed();
  }
  private point(event: PointerEvent) {
    const canvas = this.pad()?.nativeElement;
    if (!canvas) return undefined;
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX-bounds.left)*canvas.width/bounds.width, y: (event.clientY-bounds.top)*canvas.height/bounds.height };
  }
  start(event: PointerEvent) {
    if (this.action.busy()) return;
    this.changed();
    (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    this.last = this.point(event);
  }
  draw(event: PointerEvent) {
    const next = this.point(event); const last = this.last;
    const ctx = this.pad()?.nativeElement.getContext('2d');
    if (!next || !last || !ctx) return;
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.strokeStyle = '#111';
    ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(next.x,next.y); ctx.stroke();
    this.last = next; this.marked.set(true);
  }
  stop() { this.last = undefined; }
  clear() {
    const canvas = this.pad()?.nativeElement;
    if (canvas) canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);
    this.marked.set(false); this.changed();
  }
  private async image(text: string) {
    if (this.method === 'DRAWN') {
      const canvas = this.pad()?.nativeElement;
      if (!canvas || !this.marked()) throw new Error('Draw your signature or choose another method.');
      return png(canvas);
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Your browser could not prepare the image.');
    if (this.method === 'TYPED') {
      if (!text) throw new Error('Enter the text to adopt.');
      canvas.width = 1200; canvas.height = 300;
      const font = `88px "${this.font}"`;
      if (!(await document.fonts.load(font,text)).length) throw new Error('The signature font could not be loaded.');
      ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text,600,150,1120);
    } else {
      const file = this.file;
      if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || !file.size || file.size > 10*1024*1024) throw new Error('Choose a PNG, JPEG or WebP image up to 10 MiB.');
      const bitmap = await createImageBitmap(file);
      try {
        if (bitmap.width > 10000 || bitmap.height > 10000 || bitmap.width*bitmap.height > 25000000) throw new Error('The image dimensions exceed the limit.');
        const scale = Math.min(1,1800/bitmap.width,600/bitmap.height);
        canvas.width = Math.max(1,Math.round(bitmap.width*scale)); canvas.height = Math.max(1,Math.round(bitmap.height*scale));
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      } finally { bitmap.close(); }
    }
    return png(canvas);
  }
  adopt() {
    return this.action.run(async () => {
      if (!this.accepted) return;
      this.dialog.disableClose = true;
      try {
        const text = this.text.trim();
        const fieldId = this.data.field.fieldId;
        const image = this.evidenceImage ??= await this.image(text);
        this.assetId ??= await this.data.service.uploadSignatureAsset(fieldId,image);
        const input = { fieldId, method: this.method, assetId: this.assetId,
          ...(this.method === 'TYPED' && { adoptedText: text, styleId: this.styleId }) };
        const artifact = await this.data.service.createSignature(input,this.key.get(input));
        this.dialog.close({ artifactId: artifact.artifactId, previewUrl: URL.createObjectURL(image), text: input.adoptedText });
      } finally { this.dialog.disableClose = false; }
    });
  }
}
