import { ChangeDetectionStrategy, Component, inject, provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, RouterOutlet, withInMemoryScrolling } from '@angular/router';
import { AccessibilityPreferences } from './app/core/accessibility';
import { clientEnv } from './app/core/config';
import { routes } from './app/routes';


@Component({
  selector: 'zep-root', standalone: true, imports: [RouterOutlet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<a class="skip" href="#main-content">Skip to main content</a><router-outlet/>',
})
export class App {
  constructor() { inject(AccessibilityPreferences); }
}

async function start() {
  const prime = clientEnv.primeUiLicense ? await import('./app/core/prime-theme') : undefined;
  await bootstrapApplication(App, {
  providers: [
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
    provideZoneChangeDetection(),
    ...(prime && clientEnv.primeUiLicense ? [prime.primeTheme(clientEnv.primeUiLicense)] : []),
  ],
  });
}

void start().catch(() => {
  const root = document.querySelector('zep-root');
  if (root) root.textContent = 'Zep docx could not start. Reload the page and try again.';
});
