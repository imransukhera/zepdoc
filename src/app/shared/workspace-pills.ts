import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { AccessibilityPreferences } from '@/core/accessibility';

const selectedPill = ':is(button,a):is([aria-current="page"],[aria-pressed="true"],[aria-selected="true"],.active)';
const pendingPositions = new Map<string, { bounds: DOMRect; expiresAt: number }>();

@Directive({
  selector: '[workspacePills]',
  standalone: true,
  host: { class: 'workspace-pills' },
})
export class WorkspacePills {
  readonly workspacePills = input('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly accessibility = inject(AccessibilityPreferences);
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private active?: HTMLElement;
  private indicator?: HTMLSpanElement;
  private animation?: Animation;

  constructor() {
    afterNextRender(() => {
      const observer = new MutationObserver(() => this.update());
      observer.observe(this.host, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['aria-current', 'aria-pressed', 'aria-selected', 'class'],
      });
      this.host.addEventListener('click', this.rememberPosition, true);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        this.host.removeEventListener('click', this.rememberPosition, true);
        this.halt();
      });
      this.update();
    });
  }

  private readonly rememberPosition = (event: MouseEvent) => {
    const key = this.workspacePills();
    const destination = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!key || !this.active || !destination || destination === this.active || destination.parentElement !== this.host
      || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const current = this.animation && this.indicator ? this.indicator : this.active;
    pendingPositions.set(key, { bounds: current.getBoundingClientRect(), expiresAt: performance.now() + 1000 });
  };

  private update() {
    const next = this.host.querySelector<HTMLElement>(':scope > ' + selectedPill);
    if (!next || next === this.active) return;
    const key = this.workspacePills();
    const pending = key ? pendingPositions.get(key) : undefined;
    if (key) pendingPositions.delete(key);
    const current = this.animation && this.indicator ? this.indicator : this.active;
    const from = current?.getBoundingClientRect() ?? (pending && pending.expiresAt >= performance.now() ? pending.bounds : undefined);
    this.active = next;
    this.halt();
    if (!from?.width || !from.height || this.motion.matches || this.accessibility.settings().motion) return;

    const to = next.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const dx = from.left + (from.width - to.width) / 2 - to.left;
    const dy = from.top + (from.height - to.height) / 2 - to.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(from.width - to.width) < 1) return;

    const host = this.host.getBoundingClientRect();
    const indicator = this.host.ownerDocument.createElement('span');
    indicator.className = 'workspace-pill-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    Object.assign(indicator.style, {
      left: (to.left - host.left - this.host.clientLeft + this.host.scrollLeft) + 'px',
      top: (to.top - host.top - this.host.clientTop + this.host.scrollTop) + 'px',
      width: to.width + 'px',
      height: to.height + 'px',
      borderRadius: getComputedStyle(next).borderRadius,
    });
    this.indicator = indicator;
    this.host.append(indicator);
    this.host.classList.add('workspace-pill-moving');

    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const animation = indicator.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})` },
      { offset: .55, transform: `translate(${dx * .25}px, ${dy * .25}px) scale(${horizontal ? '1.12, .9' : '.9, 1.12'})` },
      { offset: .82, transform: `scale(${horizontal ? '.97, 1.04' : '1.04, .97'})` },
      { transform: 'none' },
    ], { duration: 280, easing: 'cubic-bezier(.22,.7,.24,1)' });
    this.animation = animation;
    animation.onfinish = () => this.halt();
  }

  private halt() {
    this.animation?.cancel();
    this.animation = undefined;
    this.indicator?.remove();
    this.indicator = undefined;
    this.host.classList.remove('workspace-pill-moving');
  }
}
