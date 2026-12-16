import { Injectable, signal } from '@angular/core';

type Theme = 'system' | 'light' | 'dark';
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly media = matchMedia('(prefers-color-scheme: dark)');
  readonly preference = signal<Theme>('system');
  readonly dark = signal(false);
  constructor() {
    try {
      const stored = localStorage.getItem('zep-angular-theme');
      if (stored === 'light' || stored === 'dark') this.preference.set(stored);
    } catch { /* Storage can be blocked by browser policy. */ }
    this.media.addEventListener('change', () => this.apply());
    this.apply();
  }
  set(value: Theme) {
    this.preference.set(value);
    try { localStorage.setItem('zep-angular-theme', value); } catch { /* Keep the in-memory selection. */ }
    this.apply();
  }
  private apply() {
    const setting = this.preference();
    const dark = setting === 'dark' || (setting === 'system' && this.media.matches);
    this.dark.set(dark);
    document.documentElement.classList.toggle('dark', dark);
  }
}
