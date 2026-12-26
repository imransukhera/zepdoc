import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName = 'overview'|'document'|'envelope'|'message'|'template'|'people'|'sessions'|'activity'|'settings'|'menu'|'arrow'|'plus'|'close'|'search'|'check'|'arrow-up'|'arrow-down'|'grip'|'more'|'history'|'refresh'|'pen'|'shield'|'person'|'accessibility'|'contrast'|'text'|'link'|'focus'|'sun'|'moon'|'crown'|'eye'|'eye-off';

@Component({
  selector: 'zep-icon', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`:host { display:inline-flex; align-items:center; justify-content:center; flex:none; } svg { width:1.2em; height:1.2em; }`],
  template: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    @switch(name()) {
      @case('history'){<path d="M4 11a8 8 0 1 1 2 6M4 5v6h6m2-4v5l3 2"/>}
      @case('refresh'){<path d="M19 10a7 7 0 0 0-12-4L4 9m0-5v5h5m-4 5a7 7 0 0 0 12 4l3-3m0 5v-5h-5"/>}
      @case('pen'){<path d="M4 20h16M5 16l1-4L15.5 2.5a2.1 2.1 0 0 1 3 3L9 15z"/>}
      @case('shield'){<path d="M12 3.5 19 6v5c0 4.8-2.5 7.6-7 9.5C7.5 18.6 5 15.8 5 11V6zM9 12l2 2 4-4"/>}
      @case('person'){<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1.5a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5V20"/>}
      @case('accessibility'){<circle cx="12" cy="4.5" r="1.5"/><path d="M4 8l6 2h4l6-2m-8 2v5m0 0-4 5m4-5 4 5"/>}
      @case('contrast'){<circle cx="12" cy="12" r="8"/><path d="M12 4v16m0-15a7 7 0 0 1 0 14z" fill="currentColor"/>}
      @case('text'){<path d="M5 7V5h14v2M12 5v14m-4 0h8"/>}
      @case('link'){<path d="M10 13l4-4M9 16l-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m0 8a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1"/>}
      @case('focus'){<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m5-3h6"/>}
      @case('sun'){<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>}
      @case('moon'){<path d="M20 15a8.5 8.5 0 0 1-11-11 8.6 8.6 0 1 0 11 11Z"/>}
      @case('overview'){<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><rect x="14.5" y="14.5" width="6" height="6" rx="1"/>}
      @case('document'){<path d="M7 3.5h6l5 5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1ZM13 3.5v5h5M9 13h6m-6 4h6"/>}
      @case('message'){<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-5 3V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h7"/>}
      @case('envelope'){<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>}
      @case('template'){<rect x="6.5" y="6.5" width="13" height="14" rx="1.4"/><path d="M16 6.5V4.8a.8.8 0 0 0-.8-.8H5.3a1.3 1.3 0 0 0-1.3 1.3v12M10 11h6m-6 4h6"/>}
      @case('people'){<circle cx="9" cy="8" r="3"/><path d="M3.5 19v-1a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v1m2-13a3 3 0 0 1 0 6m1 2a4 4 0 0 1 3 4v1"/>}
      @case('sessions'){<rect x="3.5" y="5.5" width="17" height="12" rx="1.6"/><path d="M9 21h6m-3-3.5V21"/>}
      @case('activity'){<path d="M4 12h4l2.5-6 4 12 2.5-6H20"/>}
      @case('settings'){<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.4" fill="var(--surface)"/><circle cx="15" cy="17" r="2.4" fill="var(--surface)"/>}
      @case('menu'){<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9 4.5v15"/>}
      @case('arrow'){<path d="M5 12h14m-5-5 5 5-5 5"/>}
      @case('plus'){<path d="M12 5v14M5 12h14"/>}
      @case('arrow-up'){<path d="M12 19V5m-5 5 5-5 5 5"/>}
      @case('arrow-down'){<path d="M12 5v14m-5-5 5 5 5-5"/>}
      @case('more'){<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>}
      @case('grip'){<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>}
      @case('search'){<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4.5 4.5"/>}
      @case('check'){<path d="m5 12 4 4L19 6"/>}
      @case('close'){<path d="m6 6 12 12M6 18 18 6"/>}
      @case('crown'){<path d="m4 8 4 4 4-7 4 7 4-4-2 9H6z"/><path d="M6.5 17h11"/>}
      @case('eye'){<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/>}
      @case('eye-off'){<path d="m3 3 18 18M10 5.7c.6-.1 1.3-.2 2-.2 6.4 0 10 6.5 10 6.5a16 16 0 0 1-3.2 3.7M6.4 7.2A16 16 0 0 0 2 12s3.6 6.5 10 6.5c1.6 0 3.1-.4 4.4-1.1M10.2 10.2a2.6 2.6 0 0 0 3.6 3.6"/>}
    }
  </svg>`
})
export class WorkspaceIcon { readonly name = input.required<IconName>(); }
