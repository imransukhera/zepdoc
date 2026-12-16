import { afterRenderEffect, ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { type IconName, WorkspaceIcon } from '@/layouts/workspace-icon';

@Component({
  selector: 'zep-landing-tabs',
  standalone: true,
  imports: [WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #tablist class="tabs" [class.scroll-on-mobile]="scrollOnMobile()" [class.segment]="appearance() === 'segment'" role="tablist" [attr.aria-label]="label()">
    @for (tab of tabs(); track tab.label; let index = $index) {
      <button type="button" role="tab" [id]="group() + '-tab-' + index"
        [attr.aria-controls]="group() + '-panel-' + index" [attr.aria-selected]="index === active()"
        [attr.tabindex]="index === active() ? 0 : -1"
        (click)="activeChange.emit(index)" (keydown)="navigate($event, index)">
        @if (tab.icon; as icon) { <zep-icon [name]="icon" aria-hidden="true"/> }
        {{ tab.label }}
      </button>
    }
  </div>`,
  styles: [`
    .tabs { display:flex; flex-wrap:wrap; gap:4px 12px; border-bottom:1px solid var(--landing-line); }
    button { border:0; border-bottom:2px solid transparent; background:transparent; padding:9px 12px; min-height:44px; color:var(--landing-muted); font-size:.9rem; font-weight:550; }
    button:hover, button[aria-selected="true"] { color:var(--landing-ink); }
    button[aria-selected="true"] { border-bottom-color:var(--brand-teal); }
    @media (max-width:500px) { .tabs { gap:0 4px; } button { padding-inline:8px; } }
    .tabs.segment { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; padding:4px; border:1px solid var(--landing-line); border-radius:10px; background:var(--landing-surface); }
    .segment button { display:flex; align-items:center; justify-content:center; gap:8px; border:1px solid transparent; border-radius:7px; }
    .segment button[aria-selected="true"] { background:var(--landing-bg-alt); border-color:color-mix(in srgb,var(--brand-teal) 45%,var(--landing-line)); color:var(--primary); }
    .segment button:focus-visible { outline-offset:-3px; }
    @media (max-width:500px) { .segment button { gap:4px; padding-inline:4px; } .segment zep-icon { display:none; } }
    @media (max-width:720px) {
      .tabs.scroll-on-mobile {
        flex-wrap:nowrap;
        gap:4px;
        max-inline-size:100%;
        overflow-x:auto;
        overscroll-behavior-x:contain;
        scrollbar-width:thin;
        scrollbar-color:var(--landing-line) transparent;
        padding-block-end:6px;
      }
      .scroll-on-mobile button { flex:none; padding-inline:12px; white-space:nowrap; }
      .scroll-on-mobile button:focus-visible { outline-offset:-3px; }
    }
  `],
})
export class LandingTabs {
  readonly tabs = input.required<readonly { label: string; icon?: IconName }[]>();
  readonly appearance = input<'underline' | 'segment'>('underline');
  readonly label = input.required<string>();
  readonly group = input.required<string>();
  readonly active = input.required<number>();
  readonly activeChange = output<number>();
  readonly scrollOnMobile = input(false);
  private readonly tablist = viewChild<ElementRef<HTMLElement>>('tablist');

  constructor() {
    afterRenderEffect(() => {
      if (!this.scrollOnMobile()) return;
      const list = this.tablist()?.nativeElement;
      const index = this.active();
      if (!list || list.scrollWidth <= list.clientWidth) return;
      const bounds = list.getBoundingClientRect();
      const active = list.querySelectorAll('button')[index]?.getBoundingClientRect();
      if (!active) return;
      const left = active.left < bounds.left ? active.left - bounds.left
        : Math.max(0, active.right - bounds.right);
      if (left) list.scrollBy({ left, behavior: 'instant' });
    });
  }


  navigate(event: KeyboardEvent, index: number) {
    const last = this.tabs().length - 1;
    const next = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    const tab = event.currentTarget as HTMLButtonElement;
    tab.parentElement?.querySelectorAll('button')[next]?.focus();
    this.activeChange.emit(next);
  }
}
