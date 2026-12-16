import { RowActions } from '@/shared/row-actions';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { TableModule } from 'primeng/table';
import { debounceTime } from 'rxjs';
import { clientEnv } from '@/core/config';
import { ActionState } from '@/shared/action-state';
import { Cursor } from '@/shared/cursor';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { WorkspacePills } from '@/shared/workspace-pills';
import { RequestState } from '@/shared/request-state';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { EnvelopeListResult, envelopeService } from './envelope-service';
import { envelopeDetailService } from './envelope-detail-service';
import { openDocumentWizard } from './open-document-wizard';
import type { EnvelopeStatus } from '@/types/api';

type ListRow = EnvelopeListResult['items'][number];
type DocumentView = 'all' | 'drafts' | 'awaiting' | 'completed';
const viewStatuses: Record<DocumentView, EnvelopeStatus[] | undefined> = {
  all:undefined, drafts:['DRAFT'], awaiting:['SENT','IN_PROGRESS'], completed:['COMPLETED'],
};

@Component({
  standalone: true, imports: [DatePipe, NgTemplateOutlet, RouterLink, ReactiveFormsModule, MatButtonModule, MatMenuModule, TableModule, RowActions, Feedback, Skeleton, WorkspacePills, Status, WorkspaceIcon],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './envelope-list.html'
})
export class EnvelopeList {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  readonly primeEnabled = !!clientEnv.primeUiLicense;
  readonly cursor = new Cursor();
  readonly state = new RequestState<EnvelopeListResult>();
  readonly action = new ActionState();
  readonly pageSize = signal(20);
  readonly title = inject(ActivatedRoute).snapshot.data['title'] ?? 'Envelopes';
  readonly view = signal<DocumentView>('all');
  readonly views: {id:DocumentView;label:string}[] = [
    {id:'all',label:'All documents'}, {id:'drafts',label:'Drafts'}, {id:'awaiting',label:'Awaiting signatures'}, {id:'completed',label:'Completed'},
  ];
  readonly statuses: EnvelopeStatus[] = ['DRAFT','SENT','IN_PROGRESS','FINALIZING','COMPLETED','DECLINED','VOIDED','EXPIRED'];
  readonly filters = inject(NonNullableFormBuilder).group({ search: '', status: '' as EnvelopeStatus | '', sort: 'NEWEST' as 'NEWEST' | 'OLDEST', from: '', through: '' });
  constructor() {
    const route = inject(ActivatedRoute);
    const initial = route.snapshot.queryParamMap.get('view');
    if (initial === 'drafts' || initial === 'awaiting' || initial === 'completed') this.view.set(initial);
    const destroy = inject(DestroyRef);
    this.filters.controls.status.valueChanges.pipe(takeUntilDestroyed(destroy)).subscribe(() => this.view.set('all'));
    this.filters.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(destroy)).subscribe(() => {
      this.cursor.reset(); void this.load();
    });
    void this.load();
  }
  choose(view:DocumentView) {
    this.view.set(view);
    this.filters.controls.status.setValue('',{emitEvent:false});
    this.cursor.reset();
    void this.load();
  }
  recipients(row: ListRow) { return row.recipients.map(recipient => recipient.name).join(', ') || 'No recipients'; }
  page(next: boolean) {
    if (next) this.cursor.next(this.state.data()?.pageInfo.endCursor);
    else this.cursor.previous();
    return this.load();
  }
  load() {
    const { search, status, sort, from, through } = this.filters.getRawValue();
    const createdFrom = from ? new Date(from + 'T00:00:00').toISOString() : undefined;
    const end = through ? new Date(through + 'T00:00:00') : undefined;
    if (end) end.setDate(end.getDate() + 1);
    return this.state.load(signal => envelopeService.list({ first: this.pageSize(), after: this.cursor.current, search: search.trim() || undefined,
      status: status || undefined, statuses: status ? undefined : viewStatuses[this.view()], sort, createdFrom, createdBefore: end?.toISOString(), includeTotal: true }, signal));
  }
  create() { return openDocumentWizard(this.dialog); }
  remove(row:ListRow) {
    return this.action.run(async () => {
      if(row.status !== 'DRAFT' || !await confirm(this.dialog,'Delete draft',`Delete “${row.title}”?`,'Delete draft')) return;
      await envelopeDetailService.delete(row.id);
      this.cursor.reset();
      await this.load();
    });
  }
}
