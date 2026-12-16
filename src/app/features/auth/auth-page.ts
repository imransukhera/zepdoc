import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuthState, destination } from '@/core/auth';
import { clientEnv } from '@/core/config';
import { errorMessage } from '@/core/api-error';
import { Feedback } from '@/shared/ui';
import { authService } from './auth-service';

type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset' | 'oauth';

@Component({
  standalone: true, imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, Feedback],
  providers: [{ provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { subscriptSizing: 'dynamic' } }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth-page.html', styleUrl: './auth-page.scss'
})
export class AuthPage {
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthState);
  readonly mode = this.route.data['mode'] as Mode;
  readonly token = this.route.queryParamMap.get('token') ?? '';
  readonly next = this.route.queryParamMap.get('next');
  readonly showPassword = signal(false);
  readonly verified = signal(false);
  readonly description = computed(() => {
    if(this.step() === 'code') return 'Use the verification code sent to your email address.';
    if(this.step() === 'reset') return 'Choose a new password to recover access to your account.';
    switch(this.mode) {
      case 'login': return 'Sign in to prepare documents and track your agreements.';
      case 'signup': return 'Set up your workspace to send and manage agreements.';
      case 'forgot': return 'Enter your account email to request a recovery code.';
      case 'reset': return 'Choose a new password for your account.';
      default: return '';
    }
  });
  readonly busy = signal(false);
  readonly step = signal<'entry' | 'code' | 'reset'>('entry');
  readonly error = signal('');
  readonly message = signal('');
  private challenge = '';
  private resetToken = '';
  readonly form = inject(NonNullableFormBuilder).group({
    firstName: [''], lastName: [''], email: ['', [Validators.email, Validators.maxLength(254)]],
    password: [''], confirm: [''], code: [''],
  });
  readonly title = computed(() => this.step() === 'code' ? 'Check your email' : this.step() === 'reset' ? 'Reset password' :
    ({ login: 'Log in', signup: 'Create account', verify: 'Verify email', forgot: 'Recover your password', reset: 'Reset password', oauth: 'Signing in' }[this.mode]));
  constructor() {
    if (this.mode === 'oauth') void this.run(async () => {
      if (this.route.queryParamMap.get('status') !== 'success') throw new Error('The identity provider could not sign you in.');
      await this.auth.initialize();
      await this.continue();
    });
    if (this.mode === 'verify' && !this.token) this.message.set('Open the verification link or sign in to request a new code.');
  }
  oauthLink(provider: 'google' | 'github') {
    const url = new URL('/auth/' + provider, clientEnv.oauthOrigin);
    url.searchParams.set('returnTo', clientEnv.frontendOrigin);
    return url.href;
  }
  submit() {
    if(this.verified()) return;
    return this.run(async () => {
      const { firstName, lastName, email, password, confirm, code } = this.form.getRawValue();
      if (this.step() === 'code') {
        if (!/^\d{6}$/.test(code)) throw new Error('Enter the six-digit code.');
        if (this.mode === 'forgot') {
          this.resetToken = await authService.verifyPasswordResetCode(this.challenge, code);
          this.form.controls.password.reset();
          this.showPassword.set(false);
          this.step.set('reset');
        } else {
          this.auth.accept(await authService.verifyAuthOtp(this.challenge, code));
          await this.continue();
        }
        return;
      }
      if (this.step() === 'reset' || this.mode === 'reset') {
        this.checkPassword(password, confirm);
        const token = this.resetToken || this.token;
        if (!token) throw new Error('Open the recovery link or request a new code.');
        await authService.resetPassword(token, password);
        this.form.reset();
        await this.router.navigateByUrl('/login');
        return;
      }
      if (this.mode === 'verify') {
        await authService.verifyEmail(this.token);
        this.verified.set(true);
        this.message.set('Your email was verified. You can log in.');
        return;
      }
      if (!email.trim() || this.form.controls.email.invalid) throw new Error('Enter a valid email address.');
      if (this.mode === 'forgot') {
        this.challenge = await authService.requestPasswordResetCode(email.trim());
        this.step.set('code');
        this.message.set('Enter the recovery code if it arrives for this address.');
        return;
      }
      if (!password || Array.from(password).length > 128) throw new Error('Enter a password of up to 128 characters.');
      if (this.mode === 'signup') {
        this.checkPassword(password, confirm);
        if (!firstName.trim()) throw new Error('Enter your first name.');
        const result = await authService.register({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), password });
        if (result.session) { this.auth.accept(result.session); await this.continue(); return; }
        this.challenge = result.challengeId ?? '';
      } else {
        const result = await authService.login({ email: email.trim(), password });
        if (result.session) { this.auth.accept(result.session); await this.continue(); return; }
        this.challenge = result.challenge?.challengeId ?? '';
      }
      if (!this.challenge) throw new Error('The server did not return a verification challenge.');
      this.form.controls.password.reset();
      this.form.controls.confirm.reset();
      this.step.set('code');
    });
  }
  resend() {
    return this.run(async () => {
      const result = await authService.resendAuthOtp(this.challenge);
      this.challenge = result.challengeId;
      this.message.set('Check your email for the latest code.');
    });
  }
  private checkPassword(password: string, confirm: string) {
    const length = Array.from(password).length;
    if (length < 8 || length > 128) throw new Error('Use a password between 8 and 128 characters.');
    if (password !== confirm) throw new Error('Passwords must match.');
  }
  private async continue() {
    const user = this.auth.user();
    if (!user) throw new Error('Your account session could not be restored.');
    await this.router.navigateByUrl(destination(user.role, this.next), { replaceUrl: true });
  }
  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); } catch (error) { this.error.set(errorMessage(error)); }
    finally { this.busy.set(false); }
  }
}
