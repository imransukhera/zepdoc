import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { AuthUser } from '@/types/api';

@Component({
  selector: 'zep-account-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (image(); as url) {
      <img [src]="url" alt="" referrerpolicy="no-referrer" (error)="failed.set(url)">
    } @else { <span aria-hidden="true">{{ initials() }}</span> }
  `,
  styles: `
    :host { display: inline-grid; place-items: center; flex: none; width: var(--avatar-size, 36px); height: var(--avatar-size, 36px); overflow: hidden; border-radius: 50%; background: var(--accent); color: var(--primary); font-size: .77rem; font-weight: 600; }
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
  `,
})
export class AccountAvatar {
  readonly user = input<AuthUser | null>(null);
  protected readonly failed = signal('');
  protected readonly image = computed(() => {
    const url = this.user()?.avatarUrl?.trim();
    return url && /^https?:\/\//i.test(url) && this.failed() !== url ? url : null;
  });
  protected readonly initials = computed(() => {
    const user = this.user();
    return [user?.firstName, user?.lastName].map(part => part?.trim().charAt(0)).join('').toUpperCase() ||
      user?.email.charAt(0).toUpperCase() || '';
  });
}

