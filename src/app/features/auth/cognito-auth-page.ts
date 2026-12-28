import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS, MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { AuthState, destination } from '@/core/auth';
import { accountClient, assertMutationAllowed } from '@/core/graphql-client';
import { errorMessage, ApiError } from '@/core/api-error';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import type { AuthPayload } from '@/types/api';
import { passwordErrors, passwordRequirements } from './cognito-password';
import { socialProviders, startSocial, type SocialProvider } from './social-auth';
import { z } from 'zod';

type Mode = 'login' | 'signup' | 'forgot' | 'reset' | 'verify' | 'mfa';
type Field = 'email' | 'password' | 'confirm' | 'firstName' | 'lastName' | 'code';
const emailAddress = z.email().max(254);
const descriptions: Record<Mode, string> = {
  login: 'Sign in to prepare documents and track your agreements.',
  signup: 'Set up your workspace to send and manage agreements.',
  forgot: 'Enter your account email to request a recovery code.',
  reset: 'Enter your recovery code and choose a new password.',
  verify: 'Use the verification code sent to your email address.',
  mfa: 'Enter the current code from your authenticator app.',
};
const titles: Record<Mode, string> = {
  login: 'Log in', signup: 'Create account', forgot: 'Recover your password', reset: 'Reset password',
  verify: 'Verify email', mfa: 'Verify authenticator code',
};
const submitLabels: Partial<Record<Mode, string>> = {
  forgot: 'Send recovery code', reset: 'Save password', verify: 'Verify code', mfa: 'Verify code',
};

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatInputModule, WorkspaceIcon],
  providers: [{ provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { subscriptSizing: 'dynamic' } }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cognito-auth-page.html',
  styleUrl: './auth-page.scss',
})
export class CognitoAuthPage {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthState);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute).snapshot;

  readonly mode = signal<Mode>(this.route.data['mode']);
  readonly title = computed(() => titles[this.mode()]);
  readonly description = computed(() => descriptions[this.mode()]);
  readonly submitLabel = computed(() => submitLabels[this.mode()] ?? this.title());
  readonly alert = signal('');
  readonly notice = signal('');
  readonly busy = signal(false);
  readonly providers = signal<SocialProvider[]>([]);
  readonly socialOptions: readonly SocialProvider[] = ['Google', 'Facebook'];
  readonly unavailableProviders = computed(() => this.socialOptions.filter(provider => !this.providers().includes(provider)));
  readonly checkingProviders = signal(false);
  readonly socialPending = signal<SocialProvider | null>(null);
  readonly showPassword = signal(false);
  readonly countdown = signal(0);
  // Cooldown stays with the delivery operation when the user moves between auth steps.
  private readonly retryAt = { verify: 0, reset: 0 };
  private retryTimer?: ReturnType<typeof setInterval>;
  readonly form = inject(NonNullableFormBuilder).group({
    email: '', password: '', confirm: '',
    firstName: '', lastName: '', code: '',
  });
  private readonly passwordValue = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  readonly checks = computed(() => passwordRequirements(this.passwordValue()));
  readonly createsPassword = computed(() => ['signup', 'reset'].includes(this.mode()));
  readonly hasCode = computed(() => ['verify', 'reset', 'mfa'].includes(this.mode()));

  constructor() {
    const fields = Object.keys(this.form.controls) as Field[];
    for (const name of fields) {
      this.form.controls[name].valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
        this.alert.set('');
        if (name === 'password') this.form.controls.confirm.setErrors(null);
      });
    }
    this.destroy.onDestroy(() => clearInterval(this.retryTimer));
    if (this.mode() === 'login' || this.mode() === 'signup') {
      const request = new AbortController();
      this.checkingProviders.set(true);
      this.destroy.onDestroy(() => request.abort());
      void socialProviders(request.signal).then(providers => this.providers.set(providers))
        .catch(() => undefined).finally(() => this.checkingProviders.set(false));
    }
  }

  async continueWith(provider: SocialProvider) {
    if (this.busy() || !this.providers().includes(provider)) return;
    this.busy.set(true);
    this.alert.set('');
    this.socialPending.set(provider);
    try { await startSocial(provider, false, this.route.queryParamMap.get('next')); }
    catch (error) {
      this.alert.set(errorMessage(error));
      this.socialPending.set(null);
      this.busy.set(false);
    }
  }

  fieldErrors(name: Field): readonly string[] {
    return this.form.controls[name].errors?.['authMessages'] ?? [];
  }

  private showFieldErrors(fields: Partial<Record<Field, string[]>>) {
    const names = Object.keys(fields) as Field[];
    for (const name of names) {
      this.form.controls[name].setErrors({ authMessages: fields[name] });
      this.form.controls[name].markAsTouched();
    }
    const inputs = this.element.nativeElement.querySelectorAll<HTMLInputElement>('input[formControlName]');
    Array.from(inputs).find(input => names.includes(input.getAttribute('formControlName') as Field))?.focus();
  }

  private validateEmail() {
    const control = this.form.controls.email;
    return emailAddress.safeParse(control.value.trim()).success ? undefined : ['Enter a valid email address.'];
  }

  submit() {
    if (this.busy()) return;
    const mode = this.mode();
    const { email, password, confirm, firstName, lastName, code } = this.form.getRawValue();
    const address = email.trim();
    const errors: Partial<Record<Field, string[]>> = {};
    if (mode !== 'mfa') {
      const invalidEmail = this.validateEmail();
      if (invalidEmail) errors.email = invalidEmail;
    }
    if (mode === 'signup' && !firstName.trim()) errors.firstName = ['Enter your first name.'];
    if (mode === 'signup' && !lastName.trim()) errors.lastName = ['Enter your last name.'];
    if (mode === 'signup' && firstName.trim().length > 100) errors.firstName = ['Use no more than 100 characters.'];
    if (mode === 'signup' && lastName.trim().length > 100) errors.lastName = ['Use no more than 100 characters.'];
    if (this.hasCode() && !/^\d{6}$/.test(code)) errors.code = ['Enter the six-digit code.'];
    if (this.createsPassword()) {
      const invalid = passwordErrors(password);
      if (invalid.length) errors.password = invalid;
      if (password !== confirm || !confirm) errors.confirm = ['Enter the same password again.'];
    }
    if (mode === 'login' && !password) errors.password = ['Enter your password.'];
    this.alert.set('');
    if (Object.keys(errors).length) { this.showFieldErrors(errors); return; }

    return this.run(async () => {
      switch (mode) {
        case 'signup':
          await accountClient.post('api/auth/signup', { email: address, password, firstName: firstName.trim(), lastName: lastName.trim() });
          this.transition('verify', 'If a code arrives for this address, enter it here.');
          break;
        case 'verify':
          await accountClient.post('api/auth/confirm-signup', { email: address, code });
          this.transition('login', 'Your email is verified. Log in to continue.');
          break;
        case 'forgot':
          await accountClient.post('api/auth/forgot-password', { email: address });
          this.transition('reset', 'If a recovery code arrives for this address, enter it here.');
          break;
        case 'reset':
          await accountClient.post('api/auth/reset-password', { email: address, code, password });
          this.transition('login', 'Your password was updated.');
          break;
        case 'login': {
          const response = await accountClient.post<AuthPayload>('api/auth/login', { email: address, password });
          if (response.status === 202) this.transition('mfa');
          else await this.signedIn(response.data);
          break;
        }
        case 'mfa':
          await this.signedIn((await accountClient.post<AuthPayload>('api/auth/respond-to-challenge', { code })).data);
          break;
      }
    });
  }

  resend() {
    const mode = this.mode();
    if (this.busy() || this.countdown() || (mode !== 'verify' && mode !== 'reset')) return;
    const invalid = this.validateEmail();
    if (invalid) { this.showFieldErrors({ email: invalid }); return; }
    return this.run(async () => {
      const path = mode === 'verify' ? 'resend-confirmation' : 'forgot-password';
      await accountClient.post('api/auth/' + path, { email: this.form.controls.email.value.trim() });
      this.notice.set('If another code can be delivered, it will arrive shortly.');
    }, mode);
  }

  private async run(action: () => Promise<void>, delivery?: 'verify' | 'reset') {
    this.busy.set(true);
    this.alert.set('');
    this.notice.set('');
    try {
      assertMutationAllowed();
      await action();
    } catch (error) {
      if (error instanceof ApiError) {
        if (await this.handleApiError(error, delivery)) return;
      }
      this.alert.set(errorMessage(error));
    } finally { this.busy.set(false); }
  }

  private handleApiError(error: ApiError, delivery?: 'verify' | 'reset') {
    const mode = this.mode();
    if (mode === 'verify' && error.code === 'AUTH_PROFILE_PENDING') {
      this.transition('login', 'Email verified. Sign in to finish setting up your account.');
      return true;
    }
    if (mode === 'login' && (error.code === 'AUTH_EMAIL_UNVERIFIED' ||
        (error.status === 403 && error.message.startsWith('Confirm your email')))) {
      this.transition('verify', 'Confirm your email before signing in.');
      return true;
    }
    if (mode === 'login' && error.code === 'AUTH_PASSWORD_RESET_REQUIRED') {
      this.transition('forgot', 'Reset your password before signing in.');
      return true;
    }
    if (mode === 'mfa' && error.authenticationFailure) {
      this.transition('login');
      this.alert.set('Your sign-in challenge expired. Log in again.');
      return true;
    }
    if (error.status === 429 && error.retryAfter && (delivery || mode === 'forgot')) {
      const target = delivery ?? 'reset';
      this.retryAt[target] = Date.now() + error.retryAfter * 1_000;
      this.updateCountdown();
    }
    const fields: Partial<Record<Field, string[]>> = {};
    const inputs = Array.from(this.element.nativeElement.querySelectorAll<HTMLInputElement>('input[formControlName]'));
    for (const item of error.fields) {
      const field = item.field as Field;
      if (inputs.some(input => input.getAttribute('formControlName') === field)) (fields[field] ??= []).push(item.message);
    }
    if (Object.keys(fields).length) {
      this.showFieldErrors(fields);
      this.alert.set('Check the highlighted fields and try again.');
      return true;
    }
    if (mode === 'login' && error.authenticationFailure) this.form.controls.password.reset();
    return false;
  }

  private transition(mode: Mode, notice = '') {
    for (const name of ['password', 'confirm', 'code'] as const) this.form.controls[name].reset();
    this.showPassword.set(false);
    this.mode.set(mode);
    this.updateCountdown();
    this.notice.set(notice);
  }

  private updateCountdown() {
    clearInterval(this.retryTimer);
    const mode = this.mode();
    if (mode !== 'verify' && mode !== 'reset') { this.countdown.set(0); return; }
    const update = () => {
      this.countdown.set(Math.max(0, Math.ceil((this.retryAt[mode] - Date.now()) / 1_000)));
      if (!this.countdown()) clearInterval(this.retryTimer);
    };
    update();
    if (this.countdown()) this.retryTimer = setInterval(update, 1_000);
  }

  private async signedIn(payload: AuthPayload) {
    this.form.reset();
    this.auth.accept(payload);
    await this.router.navigateByUrl(destination(payload.user.role, this.route.queryParamMap.get('next')));
  }
}
