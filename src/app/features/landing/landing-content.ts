import type { IconName } from '@/layouts/workspace-icon';

interface MarketingFeature { title: string; description: string; icon: IconName; id?: string }

export const workflow = [
  { icon: 'document', badge: 'pen', title: 'Prepare your document', description: 'Upload your agreement, add recipients and place the fields they need to complete.' },
  { icon: 'envelope', badge: 'arrow', title: 'Send for signature', description: 'Send private signing invitations to everyone at once or in a specific order.' },
  { icon: 'check', badge: 'shield', title: 'Receive signed documents', description: 'Track progress and download the finalized PDF and audit certificate when they’re ready.' },
] as const;

export const features: readonly MarketingFeature[] = [
  { title: 'Electronic signatures', description: 'Collect signatures and initials on the same PDF you prepared.', icon: 'pen', id: 'electronic-signatures' },
  { title: 'Reusable templates', description: 'Reuse a source PDF, signing fields and recipient roles for repeat agreements.', icon: 'template', id: 'templates' },
  { title: 'Signing order', description: 'Invite signers in sequence or let them complete the agreement independently.', icon: 'people' },
  { title: 'Document revisions', description: 'Review issued versions and track the changes you make before reissuing.', icon: 'history', id: 'revisions' },
  { title: 'Audit trails', description: 'Review recorded events and download the audit certificate when available.', icon: 'activity' },
  { title: 'Signing notifications', description: 'Deliver signing invitations and notify recipients when a finalized agreement is ready.', icon: 'envelope' },
  { title: 'Personal workspace', description: 'Find envelopes, templates and contacts in one place.', icon: 'overview', id: 'workspaces' },
  { title: 'Developer APIs', description: 'Work with envelopes, templates and revisions using authenticated HTTP endpoints.', icon: 'link' },
];

export const security: readonly MarketingFeature[] = [
  { title: 'Recipient-scoped access', description: 'Private invitations limit recipients to their assigned signing request.', icon: 'link' },
  { title: 'Protected downloads', description: 'The server verifies access before issuing a document download link.', icon: 'shield' },
  { title: 'Recorded activity', description: 'Review signing events and issued revisions from the envelope history.', icon: 'history' },
];

export const demoSteps = [
  { id: 'prepare', label: 'Prepare', icon: 'document', title: 'Place each field where it belongs.', text: 'Start with a PDF and assign signature and date fields to the right recipient.' },
  { id: 'send', label: 'Send', icon: 'envelope', title: 'Choose who signs and when.', text: 'Arrange recipients in sequence or send their invitations together.' },
  { id: 'sign', label: 'Sign', icon: 'pen', title: 'Guide recipients through the agreement.', text: 'Preview the recipient experience and add a sample signature in the demo.' },
  { id: 'manage', label: 'Manage', icon: 'overview', title: 'See the status of every agreement.', text: 'Review open envelopes and find completed agreements in one place.' },
] as const;
export type DemoStep = typeof demoSteps[number]['id'];

export const industries = [
  { id: 'human-resources', label: 'Human resources', title: 'A smoother start for new hires.', text: 'Keep recurring hiring paperwork consistent and give new team members a clear signing experience.', uses: ['Internship agreements', 'Offer letters', 'Employee contracts'], document: 'Internship agreement', party: 'People Operations', purpose: 'sets out the terms of a twelve-week design internship, including the placement, supervision and agreed working schedule.' },
  { id: 'small-businesses', label: 'Small businesses', title: 'Close agreements with less follow-up.', text: 'Send client and supplier paperwork from the same workspace and see what is still waiting.', uses: ['Service agreements', 'Supplier terms', 'Client approvals'], document: 'Supplier agreement', party: 'Operations', purpose: 'sets out the delivery schedule, responsibilities and acceptance terms for a recurring supply order.' },
  { id: 'freelancers', label: 'Freelancers', title: 'Start projects with clear terms.', text: 'Reuse your contract layout and keep signed scopes of work within reach.', uses: ['Statements of work', 'Design contracts', 'Project changes'], document: 'Design statement of work', party: 'Studio Lead', purpose: 'describes the design deliverables, review milestones and acceptance criteria for the project.' },
  { id: 'education', label: 'Educational institutions', title: 'Simplify recurring administration.', text: 'Send common forms with assigned fields and follow completion from one workspace.', uses: ['Placement agreements', 'Program acknowledgments', 'Administrative forms'], document: 'Placement agreement', party: 'Program Office', purpose: 'records the placement dates, supervision arrangements and responsibilities of the participating parties.' },
  { id: 'software-developers', label: 'Software developers', title: 'Connect agreements to your workflow.', text: 'Use the authenticated API to list and manage envelopes alongside the tools you already build.', uses: ['Envelope tracking', 'Document workflows', 'Revision history'], document: 'Software services agreement', party: 'Engineering', purpose: 'defines the delivery milestones and review process for software implementation services.' },
] as const;

export const sampleAgreement = { document: 'Service agreement', party: 'Northline Studio', purpose: 'defines the scope, delivery schedule and acceptance process for a visual identity project between Northline Studio and Avery Clarke.' };

export const questions = [
  { question: 'What is Zep docx?', answer: 'Zep docx is an electronic signature workspace for preparing PDFs, sending signing invitations and managing issued and completed agreements.' },
  { question: 'How does the free plan work?', answer: 'The proposed Free plan includes five envelopes per month and one reusable template. The current workspace does not enforce these published plan allowances.' },
  { question: 'Do recipients need a Zep docx account?', answer: 'No. Recipients open their assigned request from the private invitation link.' },
  { question: 'What is an envelope?', answer: 'An envelope brings a document, its recipients, fields and signing history together in one signing request.' },
  { question: 'How are my documents protected?', answer: 'The server checks owner or recipient access before exposing documents or issuing download links. Signing invitations are scoped to the recipient.' },
] as const;

export const pricingSources = [
  { label: 'SignWell pricing', url: 'https://www.signwell.com/pricing/' },
  { label: 'Docusign US eSignature pricing', url: 'https://ecom.docusign.com/en-us/plans-and-pricing/esignature' },
] as const;
export const comparison = [
  { label: 'Entry paid plan', zep: 'Professional · $4/mo', signwell: 'Light · $10/mo', docusign: 'Personal · $10/mo' },
  { label: 'Business plan', zep: 'Business · $12/mo', signwell: 'Business · $30/mo with 3 senders', docusign: 'Business Pro · $40/mo per user' },
  { label: 'Entry paid plan allowance', zep: '70 envelopes/month', signwell: 'Unlimited documents', docusign: '5 envelopes/month' },
] as const;

interface NavLink { label: string; fragment?: string; route?: string }
interface NavGroup { label: string; links: readonly NavLink[] }
export const navigation: readonly NavGroup[] = [
  { label: 'Product', links: [
    { label: 'Electronic signatures', fragment: 'electronic-signatures' }, { label: 'Document templates', fragment: 'templates' },
    { label: 'Personal workspace', fragment: 'workspaces' }, { label: 'Document revisions', fragment: 'revisions' },
  ] },
  { label: 'Solutions', links: industries.map(industry => ({ label: industry.label, fragment: industry.id })) },
  { label: 'Developers', links: [
    { label: 'API overview', fragment: 'developers' }, { label: 'API pricing', fragment: 'api-pricing' },
    { label: 'Documentation', route: '/developers' },
  ] },
  { label: 'Resources', links: [{ label: 'FAQs', fragment: 'questions' }, { label: 'Security', fragment: 'security' }, { label: 'Accessibility help', route: '/accessibility' }] },
];
export const footerGroups: readonly NavGroup[] = [
  { label: 'Product', links: [{ label: 'Features', fragment: 'features' }, { label: 'Pricing', fragment: 'pricing' }, ...navigation[0].links.slice(1, 3)] },
  { label: 'Solutions', links: navigation[1].links.slice(0, 3) },
  navigation[2],
  { label: 'Resources', links: navigation[3].links },
];
