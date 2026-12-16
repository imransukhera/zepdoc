import { ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, input, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthState, home } from '@/core/auth';
import { errorMessage } from '@/core/api-error';
import { AccountAvatar } from '@/shared/account-avatar';
import { openAccessibilityDrawer } from '@/shared/accessibility-drawer';
import { WorkspaceIcon } from './workspace-icon';
import { ThemeToggle } from '@/shared/ui';
import { footerGroups, navigation } from '@/features/landing/landing-content';

@Component({
  selector: 'zep-brand', standalone: true, imports: [RouterLink], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="brand" [routerLink]="destination()"><img src="assets/brand.svg" width="33" height="33" alt=""> Zep<span>docx</span></a>`
})
export class Brand { readonly destination = input('/'); }

@Component({
  standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Brand, ThemeToggle, RouterLink, RouterOutlet, MatButtonModule, MatMenuModule, AccountAvatar, WorkspaceIcon],
  templateUrl: './public-layout.html',
  styleUrl: './public-layout.scss',
})
export class PublicLayout {
  protected readonly auth = inject(AuthState);
  protected readonly router = inject(Router);
  protected readonly scrollProgress = signal(0);
  protected readonly home = home;
  protected readonly year = new Date().getFullYear();
  protected readonly navigation = navigation;
  protected readonly footerGroups = footerGroups;
  protected readonly mobileNavigation = viewChild<ElementRef<HTMLDialogElement>>('mobileNavigation');
  private readonly navTrigger = viewChild<ElementRef<HTMLButtonElement>>('navTrigger');
  private readonly dialog = inject(MatDialog);
  private readonly snackbar = inject(MatSnackBar);

  constructor() {
    void this.auth.initialize().catch(() => undefined);
    this.updateScrollProgress();
    this.router.events.subscribe(event => {
      if (event instanceof NavigationEnd) {
        requestAnimationFrame(() => this.updateScrollProgress());
      }
    });
  }

  @HostListener('window:scroll')
  protected updateScrollProgress() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const scrollRange = document.documentElement.scrollHeight - window.innerHeight;
    this.scrollProgress.set(scrollRange > 0 ? Math.min(100, Math.max(0, (scrollTop / scrollRange) * 100)) : 0);
  }

  protected openAccessibility() { return openAccessibilityDrawer(this.dialog); }
  protected isHomePage(): boolean {
    return this.router.url.split(/[?#]/)[0] === '/';
  }
  protected dismissBackdrop(event: MouseEvent, dialog: HTMLDialogElement) {
    if (event.target === dialog) dialog.close();
  }
  protected restoreNavigationFocus() { this.navTrigger()?.nativeElement.focus({ preventScroll: true }); }
  @HostListener('window:resize')
  protected closeDesktopDrawer() {
    const dialog = this.mobileNavigation()?.nativeElement;
    if (dialog?.open && window.innerWidth > 900) dialog.close();
    this.updateScrollProgress();
  }

  protected async logout() {
    try { await this.auth.logout(); }
    catch (error) { this.snackbar.open(errorMessage(error), 'Dismiss'); }
  }
}

@Component({
  standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [Brand, RouterOutlet, ThemeToggle],
  template: `<header class="public-nav auth-nav"><div class="auth-nav-content"><zep-brand/><zep-theme [compact]="true"/></div></header>
    <main id="main-content" class="auth-layout"><aside class="auth-aside">
      <div class="auth-feature" aria-hidden="true"><span class="paper-back"></span><div class="paper-front">
        <img src="assets/brand.svg" width="45" height="45" alt=""><b></b><b></b><b></b><span>&#10003;</span>
      </div></div>
      <div><h2>From draft to signed agreement.</h2><p>Prepare PDFs, collect signatures, and track completed documents from one workspace.</p></div>
    </aside><div class="auth-main"><router-outlet/></div></main>`
})
export class AuthLayout {}

