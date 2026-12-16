import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { LandingTabs } from './landing-tabs';

const examples = [
  { label: 'cURL', lines: [
    ['curl', ' "https://YOUR_API_HOST/api/v1/envelopes?first=3" \\'],
    ['  -H', ' "Authorization: Bearer YOUR_ACCESS_TOKEN"'],
  ] },
  { label: 'JavaScript', lines: [
    ['const response', ' = await fetch('],
    ['', '  "https://YOUR_API_HOST/api/v1/envelopes?first=3",'],
    ['', '  { headers: { Authorization: "Bearer YOUR_ACCESS_TOKEN" } }'],
    ['', ');'],
    ['if', ' (!response.ok) throw new Error("Request failed");'],
    ['const result', ' = await response.json();'],
  ] },
] as const;

@Component({
  selector: 'zep-api-example',
  standalone: true,
  imports: [LandingTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="editor">
    <div class="editor-title"><span>List envelopes</span><button type="button" (click)="copy()">Copy code</button></div>
    <zep-landing-tabs [tabs]="examples" label="Code language" group="code" [active]="active()" (activeChange)="choose($event)"/>
    @for (example of examples; track example.label; let index = $index) {
      <div role="tabpanel" [id]="'code-panel-' + index" [attr.aria-labelledby]="'code-tab-' + index" [hidden]="index !== active()">
        <pre tabindex="0"><code>@for (line of example.lines; track $index) {<span class="code-line"><span>{{ line[0] }}</span>{{ line[1] }}</span>}</code></pre>
      </div>
    }
    <p role="status">{{ status() }}</p>
  </div>`,
  styles: [`
    :host { display:block; min-width:0; }
    .editor { --landing-ink:var(--brand-slate-light); --landing-muted:#cbd5e1; --landing-line:#475569; background:var(--brand-slate); color:var(--brand-slate-light); padding:0 16px; border:1px solid var(--landing-line); border-radius:10px; min-width:0; }
    .editor-title { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:12px 0; font-size:.85rem; font-weight:550; }
    button { background:transparent; border:1px solid var(--landing-line); border-radius:6px; color:var(--brand-slate-light); padding:6px 8px; }
    button:hover { background:#334155; }
    pre { min-height:153px; overflow:auto; margin:0; padding:16px 0; color:#c8eadc; font: .8rem/1.8 ui-monospace,monospace; }
    .code-line { display:block; }
    .code-line > span { color:#cfbcf4; }
    p { min-height:1.6rem; margin:0 0 6px; color:#cbd5e1; font-size:.75rem; }
  `],
})
export class ApiExample {
  readonly examples = examples;
  readonly active = signal(0);
  readonly status = signal('');

  choose(index: number) {
    this.active.set(index);
    this.status.set('');
  }

  async copy() {
    const code = examples[this.active()].lines.map(line => line.join('')).join('\n');
    try {
      await navigator.clipboard.writeText(code);
      this.status.set('Code copied.');
    } catch {
      this.status.set('Clipboard unavailable. Select the example to copy it.');
    }
  }
}
