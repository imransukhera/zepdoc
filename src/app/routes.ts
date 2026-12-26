import { Routes } from '@angular/router';
import { adminGuard, auditGuard, guestGuard, userGuard } from './core/guards';
import { editorGuard } from './features/fields/editor-guard';
import { signingGuard } from './features/signing/signing-guard';

const publicPage = () => import('./features/landing/public-page').then(module => module.PublicPage);
const authPage = () => import('./features/auth/cognito-auth-page').then(module => module.CognitoAuthPage);
const list = () => import('./features/envelopes/envelope-list').then(module => module.EnvelopeList);
const editor = () => import('./features/fields/editor').then(module => module.Editor);
const settings = () => import('./features/settings/settings-page').then(module => module.SettingsPage);
const workspace = () => import('./layouts/workspace').then(module => module.WorkspaceLayout);
const admin = () => import('./features/admin/admin-page').then(module => module.AdminPage);
const signing = () => import('./features/signing/signing-page').then(module => module.SigningPage);
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./layouts/layouts').then(module => module.PublicLayout),
    children: [{ path: '', title: 'Zep docx | Electronic signatures made simple', loadComponent: publicPage }] },
  { path: 'sign/:invitationToken', title: 'Sign document · Zep docx', loadComponent: signing, canDeactivate: [signingGuard] },
  { path: 'sign', title: 'Sign document · Zep docx', loadComponent: signing, canDeactivate: [signingGuard] },
  { path: 'completed', title: 'Document completion · Zep docx', loadComponent: () => import('./features/finalization/completion-page').then(module => module.CompletionPage) },
  { path: '', loadComponent: () => import('./layouts/layouts').then(module => module.AuthLayout), canActivateChild: [guestGuard], children: [
    { path: 'login', title: 'Log in · Zep docx', loadComponent: authPage, data: { mode: 'login' } },
    { path: 'signup', title: 'Create account · Zep docx', loadComponent: authPage, data: { mode: 'signup' } },
    { path: 'forgot-password', loadComponent: authPage, data: { mode: 'forgot' } },
    { path: 'reset-password', loadComponent: authPage, data: { mode: 'reset' } },
    { path: 'verify-email', loadComponent: authPage, data: { mode: 'verify' } },
  ] },
  { path: '', loadComponent: () => import('./layouts/layouts').then(module => module.AuthLayout), children: [
    { path: 'auth/callback', title: 'Completing sign-in | Zep docx',
      loadComponent: () => import('./features/auth/social-callback').then(module => module.SocialCallback) },
  ] },
  { path: 'oauth/callback', pathMatch: 'full', redirectTo: '/login' },
  { path: 'admin', loadComponent: workspace, canActivate: [adminGuard], canActivateChild: [adminGuard], data: { admin: true }, children: [
    { path: '', pathMatch: 'full', loadComponent: admin, data: { section: 'overview' } },
    { path: 'users', loadComponent: admin, data: { section: 'users' } },
    { path: 'users/:userId/sessions', loadComponent: admin, data: { section: 'sessions' } },
    { path: 'users/:userId/activity', loadComponent: admin, canActivate: [auditGuard], data: { section: 'activity' } },
    { path: 'users/:userId', loadComponent: admin, data: { section: 'user' } },
    { path: 'sessions', loadComponent: admin, data: { section: 'sessions' } },
    { path: 'activity', loadComponent: admin, canActivate: [auditGuard], data: { section: 'activity' } },
    { path: 'settings', loadComponent: admin, data: { section: 'settings' } },
    { path: 'profile', loadComponent: settings, data: { section: 'profile', admin: true } },
  ] },
  { path: '', loadComponent: workspace, canActivateChild: [userGuard], children: [
    { path: 'dashboard', title: 'Overview · Zep docx', loadComponent: () => import('./features/envelopes/dashboard').then(module => module.Dashboard) },
    { path: 'documents', title: 'Documents · Zep docx', loadComponent: list, data: { title: 'Documents' } },
    { path: 'envelopes', title: 'Envelopes · Zep docx', loadComponent: list },
    { path: 'envelopes/new', loadComponent: () => import('./features/envelopes/envelope-create').then(module => module.EnvelopeCreate) },
    { path: 'envelopes/:id/setup', loadComponent: () => import('./features/envelopes/envelope-setup').then(module => module.EnvelopeSetup) },
    { path: 'envelopes/:id/prepare', loadComponent: editor, canDeactivate: [editorGuard] },
    { path: 'envelopes/:id/revisions', loadComponent: () => import('./features/revisions/revisions-page').then(module => module.RevisionsPage) },
    { path: 'envelopes/:id', loadComponent: () => import('./features/envelopes/envelope-detail').then(module => module.EnvelopeDetail) },
    { path: 'templates', loadChildren: () => import('./features/templates/template-routes').then(module => module.templateRoutes) },
    { path: 'contacts', loadComponent: () => import('./features/contacts/contact-page').then(module => module.ContactPage) },
    { path: 'settings/profile', loadComponent: settings, data: { section: 'profile' } },
    { path: 'settings/security/recover', loadComponent: settings, data: { section: 'recover' } },
    { path: 'settings/security', loadComponent: settings, data: { section: 'security' } },
    { path: 'settings/sessions', loadComponent: settings, data: { section: 'sessions' } },
    { path: 'settings/identities', loadComponent: settings, data: { section: 'identities' } },
    { path: 'settings', loadComponent: settings, data: { section: 'overview' } },
  ] },
  { path: '', loadComponent: () => import('./layouts/layouts').then(module => module.PublicLayout), children: [
    { path: '', pathMatch: 'full', title: 'Zep docx · Electronic signatures', loadComponent: publicPage },
    { path: 'developers', title: 'Developer guide | Zep docx', loadComponent: publicPage, data: { page: 'developers' } },
    { path: 'session-unavailable', title: 'Session unavailable', loadComponent: () => import('./features/auth/session-unavailable').then(module => module.SessionUnavailable) },
    { path: 'accessibility', title: 'Accessibility | Zep docx', loadComponent: publicPage, data: { page: 'accessibility' } },
    { path: '**', loadComponent: publicPage, data: { page: 'missing' } },
  ] },
];
