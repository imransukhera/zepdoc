import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { AccessibilityPreferences } from '@/core/accessibility';

@Component({
  selector: 'zep-admin-count',
  standalone: true,
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host { font-variant-numeric: tabular-nums; }'],
  template: `
    @if (value() != null) {
      <span class="sr-only">{{ value() | number }}</span>
      <span aria-hidden="true">{{ displayed() | number }}</span>
    } @else {
      &mdash;
    }
  `,
})
export class AdminCount {
  readonly value = input<number | undefined>();
  protected readonly displayed = signal(0);
  private readonly accessibility = inject(AccessibilityPreferences);
  private readonly reduceMotion = computed(() => this.accessibility.settings().motion);
  private readonly systemMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    effect(onCleanup => {
      const target = this.value();
      const start = untracked(this.displayed);
      if (target === undefined || start === target || this.reduceMotion() || this.systemMotion.matches) {
        this.displayed.set(target ?? 0);
        return;
      }

      const duration = 650;
      let startTime: number | undefined;
      const update = (now: number) => {
        startTime ??= now;
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - (1 - progress) ** 3;
        this.displayed.set(progress === 1 ? target : Math.round(start + (target - start) * eased));
        if (progress < 1) frame = requestAnimationFrame(update);
      };
      let frame = requestAnimationFrame(update);
      const finishIfReduced = (event: MediaQueryListEvent) => {
        if (event.matches) {
          cancelAnimationFrame(frame);
          this.displayed.set(target);
        }
      };
      this.systemMotion.addEventListener('change', finishIfReduced);
      onCleanup(() => {
        cancelAnimationFrame(frame);
        this.systemMotion.removeEventListener('change', finishIfReduced);
      });
    });
  }
}
