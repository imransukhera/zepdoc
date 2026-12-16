import { RowActions } from '@/shared/row-actions';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { openTemplateWizard } from '@/features/templates/open-template-wizard';
import { openDocumentWizard } from './open-document-wizard';
import { MatMenuModule } from '@angular/material/menu';
import { AuthState } from '@/core/auth';
import { Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { RequestState } from '@/shared/request-state';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { TemplateListResult, templateService } from '@/features/templates/template-service';
import { getOverview, OverviewMetrics } from './dashboard-service';
import { EnvelopeListResult, envelopeService } from './envelope-service';
import { DashboardChart } from './dashboard-chart';
import type { EnvelopeStatus } from '@/types/api';

@Component({
  standalone: true, imports: [DatePipe, RouterLink, MatButtonModule, MatMenuModule, Feedback, Skeleton, RowActions, Status, WorkspaceIcon, DashboardChart],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl:'./dashboard.html',styleUrl:'./dashboard.scss',
})
export class Dashboard {
  private readonly dialog = inject(MatDialog);
  createDocument() { return openDocumentWizard(this.dialog); }
  async createTemplate() {
    const dialog = await openTemplateWizard(this.dialog);
    if (await firstValueFrom(dialog.afterClosed())) this.refresh();
  }
  readonly user = inject(AuthState).user;
  readonly overview = new RequestState<OverviewMetrics>();
  readonly recent = new RequestState<EnvelopeListResult>();
  readonly templates = new RequestState<TemplateListResult>();
  readonly period = signal(30);
  readonly statusRows: {status:EnvelopeStatus;label:string}[]=[
    {status:'DRAFT',label:'Draft'}, {status:'SENT',label:'Sent'}, {status:'IN_PROGRESS',label:'In progress'},
    {status:'FINALIZING',label:'Finalizing'}, {status:'COMPLETED',label:'Completed'}, {status:'DECLINED',label:'Declined'},
    {status:'VOIDED',label:'Voided'}, {status:'EXPIRED',label:'Expired'},
  ];
  constructor() { this.refresh(); }
  refresh() {
    this.choose(this.period());
    void this.recent.load(signal => envelopeService.list({ first: 3 }, signal));
    void this.templates.load(signal => templateService.list({ first: 5 }, signal));
  }
  choose(period:number) {
    this.period.set(period);
    const today = new Date();
    const from = new Date(today); from.setUTCDate(today.getUTCDate() - period + 1);
    const day = (value: Date) => value.toISOString().slice(0,10);
    void this.overview.load(signal => getOverview({ from: day(from), through: day(today) }, signal));
  }
  count(data:OverviewMetrics,status:EnvelopeStatus) { return data.statuses.find(item=>item.status===status)?.count ?? 0; }
  names(row:EnvelopeListResult['items'][number]) { return row.recipients.map(person=>person.name).join(', ') || 'No recipients'; }
}
