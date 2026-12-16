import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ThemeService } from '@/core/theme';

@Component({
  selector: 'zep-feedback', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (error()) { <p class="notice error" role="alert">{{ error() }}</p> }
    @if (loading()) { <div class="feedback-skeleton" role="status" aria-label="Loading">
      <span class="skeleton-line"></span><span class="skeleton-line short"></span><span class="sr-only">Loading</span>
    </div> }`
})
export class Feedback {
  readonly error = input('');
  readonly loading = input(false);
}

@Component({
  selector: 'zep-status', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="status" [class.success]="['COMPLETED','READY','ACTIVE','SIGNED','APPROVED','ACCEPTED'].includes(value())"
    [class.working]="['SENT','IN_PROGRESS','VIEWED','ACTIVE'].includes(value())" [class.waiting]="['WAITING','PENDING','PROCESSING','QUEUED','FINALIZING'].includes(value())"
    [class.negative]="['FAILED','VOIDED','DECLINED','REVOKED','DISABLED','EXPIRED'].includes(value())">{{ value().split('_').join(' ') }}</span>`
})
export class Status { readonly value = input.required<string>(); }

@Component({
  selector: 'zep-theme', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .theme-toggle.compact {
      width:32px;
      height:32px;
      padding:0;
      border-radius:50%;
      border-color:var(--landing-line,var(--line));
      background:var(--landing-bg,var(--surface));
      color:var(--landing-muted,var(--muted));
      box-shadow:none;
    }
    .theme-toggle.compact:hover {
      background:var(--landing-surface,var(--surface-muted));
      color:var(--landing-ink,var(--ink));
    }
    .theme-toggle.compact svg { width:16px; height:16px; }
  `],
  template: `<button type="button" class="theme-toggle" [class.compact]="compact()" (click)="toggle()"
    [attr.aria-label]="theme.dark() ? 'Switch to light theme' : 'Switch to dark theme'"
    [attr.title]="theme.dark() ? 'Switch to light theme' : 'Switch to dark theme'">
    @if (theme.dark()) {
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.2M12 19.8V22M2 12h2.2M19.8 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M19.1 4.9l-1.6 1.6M6.5 17.5l-1.6 1.6"/></svg>
    } @else {
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.2A8.4 8.4 0 0 1 8.8 3.8 8.5 8.5 0 1 0 20.2 15.2Z"/></svg>
    }
  </button>`
})
export class ThemeToggle {
  readonly compact = input(false);
  readonly theme = inject(ThemeService);
  toggle() { this.theme.set(this.theme.dark() ? 'light' : 'dark'); }
}

@Component({
  standalone: true, imports: [MatDialogModule, MatButtonModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="confirm-dialog"><span class="confirm-dialog-icon" aria-hidden="true">!</span><div>
    <h2 mat-dialog-title>{{ data.title }}</h2><mat-dialog-content>{{ data.message }}</mat-dialog-content></div></div>
    <mat-dialog-actions align="end" class="confirm-dialog-actions"><button mat-button [mat-dialog-close]="false">Cancel</button>
    <button mat-flat-button class="confirm-dialog-action" [mat-dialog-close]="true">{{ data.action }}</button></mat-dialog-actions>`
})
export class Confirmation {
  readonly data: { title: string; message: string; action: string } = inject(MAT_DIALOG_DATA);
}
export async function confirm(dialog: MatDialog, title: string, message: string, action = 'Confirm') {
  return (await firstValueFrom(dialog.open(Confirmation,
    { data: { title, message, action }, autoFocus: 'first-tabbable', width: '420px', maxWidth: 'calc(100vw - 32px)', panelClass: 'zep-confirm-panel' }).afterClosed())) === true;
}
