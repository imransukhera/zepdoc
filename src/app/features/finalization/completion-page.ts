import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Brand } from '@/layouts/layouts';
import { FinalizationPanel } from './finalization-panel';

@Component({
  standalone: true, imports: [RouterLink, Brand, FinalizationPanel], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<header class="public-nav"><zep-brand/></header><main id="main-content" class="public-content stack">
    <h1>Document completion</h1>
    @if (token) { <zep-finalization [completionToken]="token"/> }
    @else { <p class="notice" role="alert">Open the completion link from your email to view this document.</p> }
    <a routerLink="/">Return to Zep docx</a></main>`
})
export class CompletionPage {
  readonly token = inject(ActivatedRoute).snapshot.queryParamMap.get('token') ?? '';
  constructor() { const location = inject(Location); if (this.token) location.replaceState('/completed'); }
}
