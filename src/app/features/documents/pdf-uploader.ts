import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActionState } from '@/shared/action-state';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { Feedback } from '@/shared/ui';
import { fileService, UploadedAsset } from '@/features/files/file-service';

@Component({
  selector: 'zep-pdf-upload', standalone: true, imports: [MatButtonModule, Feedback, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .pdf-uploader { border-style: dashed; box-shadow: none; }
    .pdf-heading, .pdf-selected { display: flex; align-items: center; gap: 11px; min-width: 0; }
    .pdf-icon { width: 40px; height: 40px; display: grid; place-items: center; flex: none; border-radius: 12px; background: var(--accent); color: var(--primary); }
    .pdf-heading h3, .pdf-heading p { margin: 0; }
    .pdf-heading h3 { font-size: 1rem; }
    .pdf-heading p, .pdf-selected small { color: var(--muted); font-size: .82rem; }
    .pdf-selected { flex-wrap: wrap; border-radius: 10px; padding: 9px 11px; background: var(--surface-muted); overflow-wrap: anywhere; }
    progress { width: 100%; accent-color: var(--primary); }
  `,
  template: `<div class="panel stack pdf-uploader" (dragover)="$event.preventDefault()" (drop)="drop($event)">
    <div class="pdf-heading"><span class="pdf-icon"><zep-icon name="document"/></span>
      <div><h3>{{ replacing() ? 'Replace PDF' : 'Upload source PDF' }}</h3><p>Drop one PDF here or browse files. Maximum 50 MiB.</p></div>
    </div>
    <input #pdf type="file" accept=".pdf,application/pdf" hidden aria-label="PDF file" [disabled]="action.busy()" (change)="select($event)">
    @if (file(); as selected) {
      <div class="pdf-selected"><zep-icon name="document"/><strong>{{ selected.name }}</strong><small>{{ bytes(selected.size) }}</small></div>
    }
    @if (action.busy()) { <label class="field">Upload progress<progress max="100" [attr.value]="progress() > 0 ? progress() : null"></progress></label> }
    <zep-feedback [error]="action.error()"/>
    <div class="flex gap-2 flex-wrap">
      <button mat-stroked-button type="button" [disabled]="action.busy()" (click)="pdf.click()">{{ file() ? 'Change file' : 'Browse files' }}</button>
      <button mat-flat-button type="button" [disabled]="!file() || action.busy()" (click)="upload()">Upload PDF</button>
      @if (action.busy()) { <button mat-button type="button" (click)="controller?.abort()">Cancel upload</button> }
    </div>
  </div>`,
})
export class PdfUploader {
  readonly file = signal<File | undefined>(undefined);
  readonly replacing = input(false);
  readonly verified = output<UploadedAsset>();
  readonly progress = signal(0);
  readonly action = new ActionState();
  controller?: AbortController;
  private destroyed = false;
  constructor() { inject(DestroyRef).onDestroy(() => { this.destroyed = true; this.controller?.abort(); }); }
  bytes(bytes: number) { return (bytes / 1024 / 1024).toFixed(2) + ' MiB'; }
  select(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) this.choose(input.files[0]);
    input.value = '';
  }
  drop(event: DragEvent) {
    event.preventDefault();
    if (this.action.busy()) return;
    const files = event.dataTransfer?.files;
    if (!files?.length) return;
    if (files.length > 1) this.action.error.set('Choose one PDF.');
    else this.choose(files[0]);
  }
  private choose(file: File) {
    this.action.error.set('');
    this.file.set(file);
  }
  upload() {
    return this.action.run(async () => {
      const file = this.file();
      if (!file) return;
      this.progress.set(0);
      const controller = new AbortController();
      this.controller = controller;
      try {
        const asset = await fileService.uploadSourcePdf(file, value => this.progress.set(value), controller.signal);
        if (!this.destroyed && !controller.signal.aborted) { this.verified.emit(asset); this.file.set(undefined); }
      } finally { this.controller = undefined; }
    });
  }
}
