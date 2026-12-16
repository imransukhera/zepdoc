import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { storageClient } from '@/core/graphql-client';
import { getDocument, GlobalWorkerOptions, PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

const assets = new URL('assets/pdf/', document.baseURI);
GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', assets).href;

@Component({
  selector: 'zep-pdf-viewer', standalone: true, imports: [MatButtonModule, Feedback, Skeleton, DecimalPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display: block; min-width: 0; }
    .viewer { display:grid; gap: 10px; min-width: 0; }
    .viewport { container-type: inline-size; overflow:auto; scrollbar-gutter:stable; padding:12px; background:var(--surface-muted); border:1px solid var(--line); border-radius:14px; max-height:78vh; overflow-anchor:none; }
    .sheet { position: relative; margin: auto; background: white; color: #0e281c; box-shadow: var(--shadow); }
    .sheet canvas { display: block; width: 100%; height: 100%; }
    .overlay { position: absolute; inset: 0; }
    .thumb-link { display: inline-grid; justify-items: center; gap: .3rem; padding: .35rem; }
    .thumb-link img { width: 56px; height: 72px; object-fit: contain; background: white; }
    .pdf-controls { display:flex; align-items:center; flex-wrap:wrap; gap:6px 14px; padding:8px; background:var(--surface); border:1px solid var(--line); border-radius:12px; font-size:.8rem; }
    .pdf-controls { position:sticky; top:var(--pdf-controls-top, auto); z-index:6; }
    .pdf-control-group { display:flex; align-items:center; flex-wrap:wrap; gap:4px; }
    .pdf-controls button { min-width:auto; min-height:36px; padding-inline:9px; border-radius:8px; font-size:.78rem; }
    .pdf-readout { text-align:center; min-inline-size: 4ch; font-variant-numeric:tabular-nums; white-space:nowrap; }
    .pdf-pagination .pdf-readout { min-inline-size: 11ch; }
    @media (max-width:520px) {
      .pdf-controls { gap:4px 8px; }
      .viewport { padding:8px; max-height:70vh; }
    }
  `],
  template: `<div class="viewer">
    <div class="pdf-controls" role="group" aria-label="PDF controls">
      <div class="pdf-control-group pdf-pagination">
        <button mat-button type="button" (click)="go(page()-1)" [disabled]="page() <= 1" aria-label="Previous page">‹</button>
        <span class="pdf-readout" aria-live="polite">Page {{ page() }} of {{ count() || '…' }}</span>
        <button mat-button type="button" (click)="go(page()+1)" [disabled]="page() >= count()" aria-label="Next page">›</button>
      </div>
      <div class="pdf-control-group">
        <button mat-button type="button" (click)="changeZoom(-0.25)" [disabled]="zoom() <= 0.5" aria-label="Zoom out">−</button>
        <span class="pdf-readout" aria-live="polite">{{ zoom() * 100 | number:'1.0-0' }}%</span>
        <button mat-button type="button" (click)="changeZoom(0.25)" [disabled]="zoom() >= 3" aria-label="Zoom in">+</button>
      </div>
      <div class="pdf-control-group">
        <button mat-button type="button" (click)="fit(false)">Fit width</button>
        <button mat-button type="button" (click)="fit(true)">Fit page</button>
        <button mat-button type="button" (click)="showThumbnails.set(!showThumbnails())" [attr.aria-expanded]="showThumbnails()">Thumbnails</button>
      </div>
    </div>
    @if (showThumbnails()) {
      <nav class="flex flex-wrap gap-1" aria-label="Nearby PDF pages">
        @for (item of thumbnails(); track item.page) { <button class="thumb-link" mat-stroked-button (click)="go(item.page)" [attr.aria-current]="item.page === page() ? 'page' : null">
          <img [src]="item.url" alt="">Page {{ item.page }}</button> }
      </nav>
    }
    <zep-feedback [error]="loadError() || renderError()"/>
    @if (rotated()) { <p class="notice">Field overlays are unavailable on rotated pages.</p> }
    <div #viewport class="viewport">
      @if (!canvasVisible() && !loadError() && !renderError()) {
        <zep-skeleton layout="document" label="Loading PDF page"/>
      }
      <div class="sheet" [hidden]="!canvasVisible()" [style.width.px]="size().width" [style.height.px]="size().height">
      <canvas #canvas [style.visibility]="canvasVisible() ? null : 'hidden'" [attr.aria-label]="'PDF page ' + rendered()?.page" role="img"></canvas>
      <div class="overlay" [hidden]="!ready() || rotated()" [style.cursor]="surfaceCursor()"
        (click)="surfaceClick.emit($event)" (drop)="surfaceDrop.emit($event)" (dragover)="$event.preventDefault()"><ng-content/></div>
    </div></div>
  </div>`
})
export class PdfViewer {
  readonly url = input.required<string>();
  readonly page = input(1);
  readonly surfaceCursor = input<string | null>(null);
  readonly pageChange = output<number>();
  readonly surfaceClick = output<MouseEvent>();
  readonly surfaceDrop = output<DragEvent>();
  readonly rotationChange = output<boolean>();
  readonly pageRendered = output<number>();
  readonly count = signal(0);
  readonly zoom = signal(1);
  private readonly fitPage = signal(false);
  readonly showThumbnails = signal(false);
  readonly thumbnails = signal<{ page: number; url: string }[]>([]);
  readonly rotated = signal(false);
  readonly loadError = signal('');
  readonly renderError = signal('');
  readonly loading = signal(true);
  readonly size = signal({ width: 0, height: 0 });
  private readonly available = signal(0);
  private readonly doc = signal<PDFDocumentProxy | undefined>(undefined);
  readonly rendered = signal<{ pdf: PDFDocumentProxy; page: number } | undefined>(undefined);
  readonly canvasVisible = computed(() => {
    const rendered = this.rendered();
    return !!rendered && rendered.pdf === this.doc() && !this.renderError();
  });
  readonly ready = computed(() => this.canvasVisible() && this.rendered()?.page === this.page());
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly viewport = viewChild<ElementRef<HTMLDivElement>>('viewport');
  private readonly destroyed = inject(DestroyRef);

  constructor() {
    effect(onCleanup => {
      const element = this.viewport()?.nativeElement;
      if (!element) return;
      const observer = new ResizeObserver(([entry]) => this.available.set(Math.floor(entry.contentRect.width)));
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });
    effect(onCleanup => {
      const url = this.url();
      if (!url) return;
      this.doc.set(undefined);
      this.loading.set(true);
      this.loadError.set('');
      this.count.set(0);
      const controller = new AbortController();
      let task: ReturnType<typeof getDocument> | undefined;
      const load = async () => {
        const result = await storageClient.get<ArrayBuffer>(url, { responseType: 'arraybuffer', signal: controller.signal });
        if (controller.signal.aborted) return;
        task = getDocument({
          data: new Uint8Array(result.data),
          cMapUrl: new URL('cmaps/', assets).href, cMapPacked: true,
          standardFontDataUrl: new URL('fonts/', assets).href, wasmUrl: new URL('wasm/', assets).href,
          iccUrl: new URL('iccs/', assets).href,
        });
        const doc = await task.promise;
        if (controller.signal.aborted) return;
        this.doc.set(doc);
        this.count.set(doc.numPages);
        this.loading.set(false);
      };
      void load().catch(() => {
        if (controller.signal.aborted) return;
        this.loadError.set('The authorized PDF could not be opened. Reload the document to request a fresh link.');
        this.loading.set(false);
      });
      onCleanup(() => { controller.abort(); void task?.destroy().catch(() => undefined); });
    });
    effect(onCleanup => {
      const pdf = this.doc();
      const canvas = this.canvas()?.nativeElement;
      const page = this.page();
      const fitPage = this.fitPage();
      const width = this.available() * this.zoom();
      if (!pdf || !canvas || width <= 0 || page > pdf.numPages) return;
      let active = true;
      let render: RenderTask | undefined;
      this.renderError.set('');
      void pdf.getPage(page).then(async pdfPage => {
        if (!active) return;
        const unscaled = pdfPage.getViewport({ scale: 1 });
        const scale = width / unscaled.width;
        const pageScale = Math.max(1, window.innerHeight * .70 - 26) / unscaled.height;
        const viewport = pdfPage.getViewport({ scale:fitPage ? Math.min(scale,pageScale) : scale });
        const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(12000000 / (viewport.width * viewport.height)));
        const buffer = document.createElement('canvas');
        buffer.width = Math.max(1, Math.floor(viewport.width * ratio));
        buffer.height = Math.max(1, Math.floor(viewport.height * ratio));
        try {
          render = pdfPage.render({ canvas: buffer, viewport, transform: [ratio,0,0,ratio,0,0] });
          await render.promise;
          if (!active) return;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('The canvas context is unavailable.');
          canvas.width = buffer.width;
          canvas.height = buffer.height;
          context.drawImage(buffer, 0, 0);
        } finally {
          buffer.width = buffer.height = 0;
        }
        const previous = this.rendered();
        if (previous && (previous.pdf !== pdf || previous.page !== page)) {
          this.viewport()?.nativeElement.scrollTo({ top: 0, left: 0 });
        }
        this.size.set({ width: viewport.width, height: viewport.height });
        const rotated = pdfPage.rotate % 360 !== 0;
        this.rotated.set(rotated);
        this.rotationChange.emit(rotated);
        this.rendered.set({ pdf, page });
        this.pageRendered.emit(page);
      }).catch(() => { if (active) this.renderError.set('This page could not be rendered.'); });
      onCleanup(() => { active = false; render?.cancel(); });
    });
    effect(onCleanup => {
      const pdf = this.doc();
      const page = this.page();
      const visible = this.showThumbnails();
      this.thumbnails.set([]);
      if (!pdf || !visible) return;
      let active = true;
      let current: RenderTask | undefined;
      const renderThumbnails = async () => {
        for (let number = Math.max(1, page - 3); active && number <= Math.min(pdf.numPages, page + 3); number++) {
          const pdfPage = await pdf.getPage(number);
          if (!active) return;
          const viewport = pdfPage.getViewport({ scale: 56 / pdfPage.getViewport({ scale: 1 }).width });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          current = pdfPage.render({ canvas, viewport });
          await current.promise;
          if (active) this.thumbnails.update(items => [...items, { page: number, url: canvas.toDataURL() }]);
          canvas.width = canvas.height = 0;
        }
      };
      void renderThumbnails().catch(() => undefined);
      onCleanup(() => { active = false; current?.cancel(); });
    });
    this.destroyed.onDestroy(() => {
      const canvas = this.canvas()?.nativeElement;
      if (canvas) canvas.width = canvas.height = 0;
    });
  }
  fit(page:boolean) { this.fitPage.set(page); this.zoom.set(1); }
  changeZoom(amount:number) { this.fitPage.set(false); this.zoom.update(value=>Math.min(3,Math.max(.5,value+amount))); }
  go(page: number) { if (page >= 1 && page <= this.count()) this.pageChange.emit(page); }
}
