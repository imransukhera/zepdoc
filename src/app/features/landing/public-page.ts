import { DOCUMENT, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthState, home } from '@/core/auth';
import { clientEnv } from '@/core/config';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { AgreementDemo } from './agreement-demo';
import { ApiExample } from './api-example';
import { LandingTabs } from './landing-tabs';
import { comparison, demoSteps, features, industries, pricingSources, questions, security, workflow } from './landing-content';
import { planGroups } from './landing-pricing';

const descriptions: Record<string, string> = {
  home: 'Prepare PDFs, send signing invitations and track signed agreements and audit history with Zep docx.',
  developers: 'Use the Zep docx REST and GraphQL APIs to work with envelopes, templates and signing revisions.',
  accessibility: 'Learn about keyboard navigation and accessibility preferences in Zep docx.',
  missing: 'The requested Zep docx page could not be found.',
};
const titles: Record<string, string> = {
  home: 'Zep docx | Electronic signatures made simple',
  developers: 'Developer guide | Zep docx',
  accessibility: 'Accessibility | Zep docx',
  missing: 'Page not found | Zep docx',
};

@Component({
  standalone: true,
  imports: [RouterLink, DecimalPipe, WorkspaceIcon, AgreementDemo, ApiExample, LandingTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './public-page.scss',
  templateUrl: './public-page.html',
})
export class PublicPage {
  private readonly route = inject(ActivatedRoute);
  readonly page = (this.route.snapshot.data['page'] as string | undefined) ?? 'home';
  private readonly auth = inject(AuthState);
  readonly primaryRoute = computed(() => {
    const user = this.auth.user();
    return user ? home(user.role) : '/signup';
  });
  readonly primaryLabel = computed(() => this.auth.user() ? 'Open workspace' : 'Get started free');
  readonly demoSteps = demoSteps;
  readonly workflow = workflow;
  readonly features = features;
  readonly security = security;
  readonly industries = industries;
  readonly questions = questions;
  readonly supportEmail = clientEnv.supportEmail;
  readonly comparison = comparison;
  readonly pricingSources = pricingSources;
  readonly planTabs = planGroups.map(({ label }) => ({ label }));
  readonly billingOptions = [{ label: 'Monthly', annual: false }, { label: 'Annual', annual: true }];
  readonly demo = signal(0);
  readonly industry = signal(0);
  readonly planView = signal(0);
  readonly annual = signal(false);
  readonly planGroups = planGroups;

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    const document = inject(DOCUMENT);
    title.setTitle(titles[this.page]);
    meta.updateTag({ name: 'description', content: descriptions[this.page] });
    for (const [key, value] of Object.entries({
      title: titles[this.page], description: descriptions[this.page], type: 'website',
      site_name: 'Zep docx', image: new URL('assets/brand.svg', document.baseURI).href,
    })) {
      meta.updateTag({ property: 'og:' + key, content: value });
    }
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe(fragment => {
      const industry = industries.findIndex(item => item.id === fragment);
      if (industry >= 0) this.industry.set(industry);
      if (fragment === 'api-pricing') this.planView.set(1);
      if (fragment === 'pricing') this.planView.set(0);
    });
  }
}
