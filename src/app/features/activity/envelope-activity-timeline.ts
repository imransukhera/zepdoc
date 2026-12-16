import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { IconName, WorkspaceIcon } from '@/layouts/workspace-icon';
import { RequestState } from '@/shared/request-state';
import { Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { activityService, EnvelopeActivityItem, EnvelopeActivityPage } from './activity-service';

const eventTitles: Record<string, string> = {
  COMPLETION_EMAIL_ACCEPTED: 'Completion Email Accepted By Provider',
  COMPLETION_EMAIL_FAILED: 'Completion Email Failed',
  RECIPIENT_ACTION_EMAIL_ACCEPTED: 'Signing Update Accepted By Email Provider',
  RECIPIENT_ACTION_EMAIL_FAILED: 'Signing Update Email Failed',
  SIGNING_INVITATION_ACCEPTED: 'Signing Invitation Accepted By Email Provider',
  SIGNING_INVITATION_FAILED: 'Signing Invitation Email Failed',
  SIGNED_DOCUMENT_PUBLISHED: 'Final PDF Published',
  AUDIT_CERTIFICATE_PUBLISHED: 'Audit Certificate Published',
};

const categoryIcons: Record<string, IconName> = {
  Email: 'envelope',
  Document: 'document',
  Signing: 'pen',
  Recipient: 'people',
  Envelope: 'activity',
};

@Component({
  selector: 'zep-envelope-activity',
  imports: [DatePipe, RouterLink, MatButtonModule, Feedback, Skeleton, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './envelope-activity-timeline.html',
  styleUrl: './envelope-activity-timeline.scss',
})
export class EnvelopeActivityTimeline {
  readonly envelopeId = input.required<string>();
  protected readonly state = new RequestState<EnvelopeActivityPage>();
  private readonly icons = categoryIcons;

  constructor() {
    effect(() => {
      const id = this.envelopeId();
      this.state.data.set(undefined);
      void this.state.load(signal => activityService.listEnvelopeActivity(id, null, signal));
    });
  }

  protected load(next = false) {
    const id = this.envelopeId();
    const current = this.state.data();
    const cursor = next ? current?.pageInfo.endCursor : null;
    if (this.state.loading() || (next && !cursor)) return;
    return this.state.load(async signal => {
      const page = await activityService.listEnvelopeActivity(id, cursor ?? null, signal);
      const previous = next ? current?.items ?? [] : [];
      const seen = new Set(previous.map(item => item.id));
      return { ...page, items: [...previous, ...page.items.filter(item => !seen.has(item.id))] };
    });
  }

  protected category(event: EnvelopeActivityItem) {
    const type = event.eventType;
    if (type.includes('_EMAIL_') || type === 'SIGNING_INVITATION_ACCEPTED' || type === 'SIGNING_INVITATION_FAILED') return 'Email';
    if (type.startsWith('DOCUMENT_') || type === 'AUDIT_CERTIFICATE_PUBLISHED') return 'Document';
    if (/^(SIGN|FIELD|ELECTRONIC|RECIPIENT_(SIGNED|APPROVED|DECLINED)|PDF_GENERATION)/.test(type)) return 'Signing';
    if (type.startsWith('RECIPIENT_') || type === 'NEXT_RECIPIENT_ACTIVATED') return 'Recipient';
    return 'Envelope';
  }

  protected icon(event: EnvelopeActivityItem) { return this.icons[this.category(event)]; }

  protected title(type: string) {
    return eventTitles[type] ?? type.toLowerCase().replaceAll('_', ' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
  }

  protected details(event: EnvelopeActivityItem) {
    return Object.entries(event.metadata ?? {}).map(([key, value]) => ({
      label: key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase()),
      value,
    }));
  }
}

