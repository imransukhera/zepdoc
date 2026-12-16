import { effect, Injectable, signal } from '@angular/core';

export const accessibilityOptions = [
  { key: 'contrast', label: 'Higher contrast', description: 'Make text and borders stand out.' },
  { key: 'motion', label: 'Reduce motion', description: 'Minimize animation and transitions.' },
  { key: 'spacing', label: 'Increase text spacing', description: 'Give letters and lines more room.' },
  { key: 'links', label: 'Highlight links', description: 'Underline links throughout the app.' },
  { key: 'focus', label: 'Enhance focus indicators', description: 'Make keyboard focus easier to see.' },
] as const;

type OptionKey = typeof accessibilityOptions[number]['key'];
type Preferences = { textSize: number } & Record<OptionKey, boolean>;

const storageKey = 'zep-angular-accessibility';
const defaults: Preferences = { textSize: 100, contrast: false, motion: false, spacing: false, links: false, focus: false };
const clampSize = (size: number) => Math.round(Math.max(100, Math.min(150, size)) / 10) * 10;

function restore(): Preferences {
  try {
    const value: Partial<Preferences> | null = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (!value || typeof value !== 'object') return defaults;
    const settings = { ...defaults };
    if (typeof value.textSize === 'number' && Number.isFinite(value.textSize)) settings.textSize = clampSize(value.textSize);
    for (const { key } of accessibilityOptions) settings[key] = value[key] === true;
    return settings;
  } catch { return defaults; }
}

@Injectable({ providedIn: 'root' })
export class AccessibilityPreferences {
  private readonly current = signal(restore());
  readonly settings = this.current.asReadonly();

  constructor() {
    effect(() => {
      const value = this.settings();
      const root = document.documentElement;
      root.style.setProperty('--accessibility-text-size', value.textSize + '%');
      for (const { key } of accessibilityOptions) root.classList.toggle('a11y-' + key, value[key]);
      try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Keep the in-memory settings. */ }
    });
  }

  setSize(size: number) { this.current.update(settings => ({ ...settings, textSize: clampSize(size) })); }
  toggle(key: OptionKey) { this.current.update(settings => ({ ...settings, [key]: !settings[key] })); }
  reset() { this.current.set(defaults); }
  
}

