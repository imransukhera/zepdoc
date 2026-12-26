import { RowActions } from '@/shared/row-actions';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { AuthState } from '@/core/auth';
import { ThemeService } from '@/core/theme';
import { AccountAvatar } from '@/shared/account-avatar';
import { IconName, WorkspaceIcon } from '@/layouts/workspace-icon';
import { ActionState } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { WorkspacePills } from '@/shared/workspace-pills';
import { adminApi } from '@/features/admin/admin-api';
import { accountClient, accountRequest } from '@/core/graphql-client';
import { passwordErrors } from '@/features/auth/cognito-password';
import { socialProviders, startSocial, type SocialProvider } from '@/features/auth/social-auth';
import { userService } from '@/features/users/user-service';
import type { AuthIdentity, AuthSession, UserProfile } from '@/types/api';

@Component({
  standalone:true,imports:[DatePipe,ReactiveFormsModule,RouterLink,RouterLinkActive,MatButtonModule,Feedback, Skeleton, WorkspacePills, RowActions, MatMenuModule,Status,WorkspaceIcon,AccountAvatar],changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./settings-page.html',styleUrl:'./settings-page.scss'
})
export class SettingsPage {
  private readonly router = inject(Router);
  private readonly route=inject(ActivatedRoute).snapshot;
  private readonly auth=inject(AuthState);
  private readonly fb=inject(NonNullableFormBuilder);
  private readonly dialog=inject(MatDialog);
  readonly section=this.route.data['section'] as 'overview'|'profile'|'security'|'sessions'|'identities'|'recover';
  readonly admin=this.route.data['admin']===true;
  readonly title={overview:'Settings',profile:'Profile',security:'Account security',sessions:'Sessions',identities:'Sign-in methods',recover:'Recover your password'}[this.section];
  readonly descriptions = {
    overview: 'Manage your appearance, profile, and account preferences.',
    profile: 'Update your name and profile photo.',
    security: 'Verify your email and manage your password.',
    sessions: 'Review the devices and browsers signed in to your account.',
    identities: 'Manage the sign-in providers linked to your account.',
    recover: 'Reset your password using a code sent to your account email.',
  };
  readonly tabs: { path: string; label: string; icon: IconName; exact?: boolean }[] = [
    { path: '/settings', label: 'Settings', icon: 'settings', exact: true },
    { path: '/settings/profile', label: 'Profile', icon: 'person' },
    { path: '/settings/security', label: 'Security', icon: 'shield' },
    { path: '/settings/sessions', label: 'Sessions', icon: 'sessions' },
    { path: '/settings/identities', label: 'Sign-in methods', icon: 'envelope' },
  ];
  readonly theme = inject(ThemeService);
  readonly action=new ActionState();
  readonly account=this.auth.user;
  readonly profile=new RequestState<UserProfile>();
  readonly sessions=new RequestState<AuthSession[]>();
  readonly identities=new RequestState<AuthIdentity[]>();
  readonly profileForm=this.fb.group({firstName:['',[Validators.required,Validators.maxLength(50)]],lastName:['',Validators.maxLength(50)],avatarUrl:''});
  readonly password=this.fb.group({current:'',next:'',confirm:'',code:''});
  readonly providers = signal<SocialProvider[]>([]);
  readonly message=signal('');
  readonly resetReady=signal(false);
  constructor() {
    void this.load();
    if (this.section === 'identities') {
      void socialProviders().then(providers => this.providers.set(providers)).catch(() => undefined);
    }
  }
  linkProvider(provider: SocialProvider) {
    return this.action.run(() => startSocial(provider, true));
  }
  async load(){
    if(this.section==='profile'||this.section==='security') await this.profile.load(async signal=>{
      const data=this.admin?await adminApi.profile(signal):await userService.getMyProfile();
      if (!signal.aborted) this.resetProfileForm(data);
      return data;
    });
    if (this.section === 'sessions') await this.sessions.load(async () =>
      (await accountRequest<{ sessions: AuthSession[] }>('api/auth/sessions')).sessions);
    if (this.section === 'identities') await this.identities.load(async () =>
      (await accountRequest<{ identities: AuthIdentity[] }>('api/auth/identities')).identities);
  }
  updateProfile(){
    return this.action.run(async()=>{
      const {firstName,lastName,avatarUrl}=this.profileForm.getRawValue();
      if(!firstName.trim() || this.profileForm.invalid)throw new Error('Enter a valid first name.');
      const avatar=avatarUrl.trim();
      if(avatar && !/^https?:\/\//i.test(avatar))throw new Error('Enter an HTTP or HTTPS avatar URL.');
      const input={firstName:firstName.trim(),lastName:lastName.trim() || null,avatarUrl:avatar || null};
      const saved = this.admin ? await adminApi.updateProfile(input) : await userService.updateMyProfile(input);
      this.profile.data.set(saved);
      this.resetProfileForm(saved);
      this.auth.updateProfile(saved);
      this.message.set('Profile saved.');
    });
  }
  private resetProfileForm(user: UserProfile) {
    this.profileForm.reset({ firstName: user.firstName, lastName: user.lastName ?? '', avatarUrl: user.avatarUrl ?? '' });
  }
  changePassword() {
    return this.action.run(async () => {
      const value = this.password.getRawValue();
      if (!value.current) throw new Error('Enter your current password.');
      this.validatePassword(value.next, value.confirm);
      await accountRequest('api/auth/change-password', { currentPassword: value.current, password: value.next });
      this.password.reset();
      this.message.set('Password changed.');
    });
  }
  requestRecovery() {
    return this.action.run(async () => {
      const email = this.account()?.email;
      if (!email) throw new Error('Your account email is unavailable.');
      await accountClient.post('api/auth/forgot-password', { email });
      this.resetReady.set(true);
      this.message.set('If a recovery code can be delivered, it will arrive shortly.');
    });
  }
  reset() {
    return this.action.run(async () => {
      const email = this.account()?.email;
      if (!email) throw new Error('Your account email is unavailable.');
      const value = this.password.getRawValue();
      this.validatePassword(value.next, value.confirm);
      await accountClient.post('api/auth/reset-password', { email, password: value.next, code: this.code(value.code) });
      this.password.reset();
      this.resetReady.set(false);
      await this.auth.logout();
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    });
  }
  revoke(session:AuthSession){
    return this.action.run(async()=>{
      if(!await confirm(this.dialog,'Revoke session','End this account session?','Revoke session'))return;
      await accountRequest('api/auth/revoke-session', { sessionId: session.id });
      await this.load();
    });
  }
  private code(value:string){if(!/^\d{6}$/.test(value))throw new Error('Enter the six-digit code.');return value;}
  private validatePassword(value:string,confirm:string){
    const [issue] = passwordErrors(value);
    if (issue) throw new Error(issue);
    if(value!==confirm)throw new Error('Passwords must match.');
  }
}
