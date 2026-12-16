interface LandingPlan {
  name: string;
  summary: string;
  monthly: number | null;
  annual: number | null;
  featured?: boolean;
}

interface PlanFeature<Values> {
  label: string;
  values: Values;
  showOnCard?: boolean;
}

interface PlanGroup<Plans extends readonly LandingPlan[]> {
  label: string;
  plans: Plans;
  features: readonly PlanFeature<{ [Index in keyof Plans]: string | number | boolean }>[];
  note?: string;
}

export const planGroups: readonly [
  PlanGroup<readonly [LandingPlan, LandingPlan, LandingPlan, LandingPlan]>,
  PlanGroup<readonly [LandingPlan, LandingPlan, LandingPlan]>,
] = [
  {
    label: 'Workspace plans',
    plans: [
      { name: 'Free', summary: 'For occasional agreements', monthly: 0, annual: 0 },
      { name: 'Professional', summary: 'For independent professionals', monthly: 5, annual: 48 },
      { name: 'Business', summary: 'For teams that send agreements regularly', monthly: 15, annual: 144, featured: true },
      { name: 'Enterprise', summary: 'For organizations with custom requirements', monthly: null, annual: null },
    ],
    features: [
      { label: 'Envelopes per month', values: [5, 70, '∞', '∞'], showOnCard: true },
      { label: 'Templates', values: [1, '5–7', '20–30', 'Custom'], showOnCard: true },
      { label: 'Senders', values: [1, 1, 3, 'Custom'], showOnCard: true },
      { label: 'Workspaces', values: [1, 1, 3, 'Custom'], showOnCard: true },
      { label: 'Maximum file size', values: ['10 MB', '20 MB', '25 MB', 'Custom'], showOnCard: true },
      { label: 'Multiple signers', values: [true, true, true, true] },
      { label: 'Signing order', values: [true, true, true, true] },
      { label: 'Audit trail', values: [true, true, true, true] },
      { label: 'Final PDF download', values: [true, true, true, true] },
      { label: 'Email reminders', values: [true, true, true, true] },
      { label: 'Template links', values: [false, true, true, true], showOnCard: true },
      { label: 'Bulk sending', values: [false, false, true, true], showOnCard: true },
      { label: 'Team management', values: [false, false, true, true], showOnCard: true },
      { label: 'Custom branding', values: [false, false, true, true], showOnCard: true },
    ],
    note: 'Business envelope usage is subject to fair use. Enterprise envelope usage follows contract terms.',
  },
  {
    label: 'Developer API',
    plans: [
      { name: 'Sandbox', summary: 'For testing an integration', monthly: 0, annual: 0 },
      { name: 'API Starter', summary: 'For launching an integration', monthly: 10, annual: 96 },
      { name: 'API Growth', summary: 'For higher-volume integrations', monthly: 35, annual: 336 },
    ],
    features: [
      { label: 'Test envelopes per month', values: [25, 50, 100], showOnCard: true },
      { label: 'Live envelopes per month', values: [0, 100, 500], showOnCard: true },
      { label: 'API keys', values: [1, 3, 5], showOnCard: true },
      { label: 'REST APIs', values: [true, true, true], showOnCard: true },
      { label: 'Webhooks', values: [true, true, true], showOnCard: true },
      { label: 'Embedded signing', values: ['Test only', true, true], showOnCard: true },
      { label: 'Additional live envelopes', values: [false, '$0.12 each', '$0.08 each'], showOnCard: true },
    ],
  },
];
