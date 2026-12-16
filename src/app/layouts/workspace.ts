import { A11yModule } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs';
import { AuthState } from '@/core/auth';
import { errorMessage } from '@/core/api-error';
import { Connectivity } from '@/core/connectivity';
import { AccountAvatar } from '@/shared/account-avatar';
import { openAccessibilityDrawer } from '@/shared/accessibility-drawer';
import { ThemeToggle } from '@/shared/ui';
import { Brand } from './layouts';
import { WorkspaceIcon, IconName } from './workspace-icon';

interface NavItem { path: string; label: string; icon: IconName; exact?: boolean }
const userLinks: NavItem[] = [
  {path:'/dashboard',label:'Overview',icon:'overview',exact:true},
  {path:'/envelopes',label:'Envelopes',icon:'envelope'}, {path:'/templates',label:'Templates',icon:'template'},
  {path:'/contacts',label:'Contacts',icon:'people'},
];
const adminLinks: NavItem[] = [
  {path:'/admin',label:'Overview',icon:'overview',exact:true}, {path:'/admin/users',label:'Users',icon:'people'},
  {path:'/admin/sessions',label:'Sessions',icon:'sessions'}, {path:'/admin/activity',label:'Audit activity',icon:'activity'},
];

@Component({
  standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, Brand, ThemeToggle, RouterLink, RouterLinkActive, RouterOutlet, MatMenuModule, WorkspaceIcon, AccountAvatar],
  templateUrl: './workspace.html', styleUrl: './workspace.scss'
})
export class WorkspaceLayout {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly snackbar = inject(MatSnackBar);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('navTrigger');
  readonly auth = inject(AuthState);
  readonly connectivity = inject(Connectivity);
  readonly admin = inject(ActivatedRoute).snapshot.data['admin'] === true;
  readonly home = this.admin ? '/admin' : '/dashboard';
  readonly profile = this.admin ? '/admin/profile' : '/settings/profile';
  readonly settings = this.admin ? '/admin/settings' : '/settings';
  readonly mobile = signal(inject(BreakpointObserver).isMatched('(max-width: 800px)'));
  readonly compact = signal(false);
  readonly drawer = signal(false);
  readonly path = signal(this.router.url);
  readonly links = computed(() => this.admin ? adminLinks.filter(link => link.icon !== 'activity' || this.auth.user()?.role === 'SUPER_ADMIN') : userLinks);
  readonly crumb = computed(() => {
    const url = this.path().split(/[?#]/)[0];
    return [...this.links(),{path:this.settings,label:'Settings'},{path:this.profile,label:'Profile'}]
      .filter(link => url === link.path || url.startsWith(link.path + '/'))
      .sort((a,b) => b.path.length-a.path.length)[0]?.label ?? 'Overview';
  });
  constructor() {
    effect(() => {
      if (!this.auth.user()) {
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
    inject(BreakpointObserver).observe('(max-width: 800px)').pipe(takeUntilDestroyed()).subscribe(result => {
      this.mobile.set(result.matches);
      this.drawer.set(false);
    });
    this.router.events.pipe(filter(event => event instanceof NavigationEnd),takeUntilDestroyed()).subscribe(event => {
      this.path.set(event.urlAfterRedirects);
      if(this.drawer()) this.closeDrawer();
    });
  }
  openAccessibility() {
    const mobile = this.mobile();
    if (mobile) this.drawer.set(false);
    const offset = mobile ? 0 : this.compact() ? 76 : 244;
    openAccessibilityDrawer(this.dialog, offset, !mobile).afterClosed().subscribe(() => {
      if (mobile) this.trigger()?.nativeElement.focus();
    });
  }
  toggle() {
    if(!this.mobile()) { this.compact.update(value=>!value); return; }
    this.drawer.set(true);
  }
  closeDrawer() {
    this.drawer.set(false);
    requestAnimationFrame(() => this.trigger()?.nativeElement.focus());
  }
  async logout() {
    try { await this.auth.logout(); }
    catch (error) { this.snackbar.open(errorMessage(error), 'Dismiss'); }
  }
}
