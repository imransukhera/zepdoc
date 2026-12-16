import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { debounceTime } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { openTemplateWizard } from './open-template-wizard';
import { Cursor } from '@/shared/cursor';
import { RequestState } from '@/shared/request-state';
import { Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import type { TemplateSummary } from '@/types/api';
import { templateService, TemplateListResult } from './template-service';

@Component({
  standalone:true,imports:[DatePipe,RouterLink,ReactiveFormsModule,MatButtonModule,Feedback, Skeleton,Status,WorkspaceIcon],changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<div class="stack"><header class="page-heading"><div><h1>Templates</h1><p>Reuse document layouts and recipient placeholders.</p></div><button type="button" mat-flat-button (click)="create()"><zep-icon name="plus"/> Create template</button></header><section class="panel stack">
    <form [formGroup]="filters" class="field-grid"><label class="field">Search templates<input formControlName="search" type="search" placeholder="Search by template name"></label>
      <label class="field">Status<select formControlName="status"><option value="">All statuses</option><option>DRAFT</option><option>ACTIVE</option><option>ARCHIVED</option></select></label>
      <label class="field">Sort<select formControlName="sort"><option value="NEWEST">Newest</option><option value="OLDEST">Oldest</option></select></label></form>
    <zep-feedback [error]="state.error()"/>
    @if (state.loading() && !state.data()) { <zep-skeleton layout="table" label="Loading templates"/> }
    @if(state.data(); as page) {
      <div class="table-scroll" tabindex="0" role="region" aria-label="Templates" [attr.aria-busy]="state.loading()"><table><thead><tr>
        <th scope="col">Template</th><th scope="col">Status</th><th scope="col">Placeholders</th><th scope="col">Updated</th>
      </tr></thead><tbody>@for(item of page.items;track item.id) {
        <tr><td><a [routerLink]="['/templates',item.id]">{{item.name}}</a><small>{{item.description || item.subject}}</small></td>
          <td><zep-status [value]="item.status"/></td><td>{{item.recipientCount ?? 0}}</td><td>{{item.updatedAt | date:'mediumDate'}}</td></tr>
      } @empty { <tr><td class="table-empty" colspan="4">No templates match your filters.</td></tr> }</tbody></table></div>
      <footer class="table-footer"><div class="pagination-summary"><label>Rows per page<select [value]="pageSize()" (change)="pageSize.set(+$any($event.target).value); cursor.reset(); load()"><option [value]="10">10</option><option [value]="20">20</option><option [value]="50">50</option></select></label><span>{{page.items.length ? 'Showing ' + (((cursor.index-1)*pageSize())+1) + '–' + (((cursor.index-1)*pageSize()+page.items.length)) + ' entries' : 'No entries'}}</span></div>
      <nav class="pagination-nav" aria-label="Template pages">
        <button mat-stroked-button (click)="move(false)" [disabled]="cursor.index===1 || state.loading()">Previous</button>
        <button mat-stroked-button (click)="move(true)" [disabled]="!page.pageInfo.hasNextPage || state.loading()">Next</button>
        <button mat-button (click)="load()">Refresh</button></nav></footer>
    }
  </section></div>`
})
export class TemplateList {
  private readonly fb=inject(NonNullableFormBuilder);
  private readonly dialog=inject(MatDialog);
  readonly state=new RequestState<TemplateListResult>();
  readonly cursor=new Cursor();
  readonly pageSize=signal(20);
  readonly filters=this.fb.group({search:'',status:'' as ''|TemplateSummary['status'],sort:'NEWEST' as 'NEWEST'|'OLDEST'});
  constructor() {
    this.filters.valueChanges.pipe(debounceTime(280),takeUntilDestroyed(inject(DestroyRef))).subscribe(() => { this.cursor.reset(); void this.load(); });
    void this.load();
  }
  load() {
    const {search,status,sort}=this.filters.getRawValue();
    return this.state.load(signal=>templateService.list({first:this.pageSize(),after:this.cursor.current,search:search.trim() || undefined,status:status || undefined,sort},signal));
  }
  move(next:boolean) { if(next) this.cursor.next(this.state.data()?.pageInfo.endCursor); else this.cursor.previous(); return this.load(); }
  async create() {
    const dialog = await openTemplateWizard(this.dialog);
    if (await firstValueFrom(dialog.afterClosed())) await this.load();
  }
}
