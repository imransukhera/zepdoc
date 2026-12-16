import { RowActions } from '@/shared/row-actions';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { debounceTime } from 'rxjs';
import { ActionState } from '@/shared/action-state';
import { Cursor } from '@/shared/cursor';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { ContactDialog } from './contact-dialog';
import { formDialogConfig } from '@/shared/form-dialog';
import { firstValueFrom } from 'rxjs';
import { Contact, contactName, contactService, ContactSort } from './contact-service';

@Component({
  standalone:true, imports:[ReactiveFormsModule,MatButtonModule, RowActions, MatMenuModule,Feedback,Skeleton], changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<div class="stack"><header class="page-heading"><div><h1>Contacts</h1><p>Manage the people you send documents to.</p></div><button mat-flat-button type="button" (click)="openCreate()">+ New contact</button></header>
    <section class="panel stack"><form class="field-grid" [formGroup]="filters"><label class="field">Search contacts<input formControlName="search" type="search" placeholder="Search by name or email"></label>
      <label class="field">Sort<select formControlName="sort"><option value="NAME">Name</option><option value="RECENT">Recently added</option></select></label></form>
      <zep-feedback [error]="state.error()"/>
      @if (state.loading() && !state.data()) { <zep-skeleton layout="table" label="Loading contacts"/> }
      @if (state.data(); as page) {
        <div class="table-scroll" tabindex="0" role="region" aria-label="Contacts" [attr.aria-busy]="state.loading()"><table><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Company</th><th scope="col" class="table-actions"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>@for (contact of page.items; track contact.id) {
            <tr><td>{{ name(contact) }}</td><td>{{ contact.email }}</td><td>{{ contact.company }}</td>
            <td class="table-actions"><zep-row-actions [menu]="actions" [record]="name(contact)"/>
              <mat-menu #actions="matMenu"><button mat-menu-item type="button" (click)="openEdit(contact)">Edit contact</button>
                <button mat-menu-item type="button" (click)="remove(contact)" [disabled]="action.busy()">Delete contact</button></mat-menu></td></tr>
          } @empty { <tr><td colspan="4">No matching contacts.</td></tr> }</tbody></table></div>
        <footer class="table-footer"><div class="pagination-summary"><label>Rows per page<select [value]="pageSize()" (change)="pageSize.set(+$any($event.target).value); cursor.reset(); load()"><option [value]="10">10</option><option [value]="20">20</option><option [value]="50">50</option></select></label><span>{{page.items.length ? 'Showing ' + (((cursor.index-1)*pageSize())+1) + '–' + (((cursor.index-1)*pageSize())+page.items.length) + ' entries' : 'No entries'}}</span></div>
        <nav class="pagination-nav" aria-label="Contacts pages"><button mat-stroked-button (click)="pageBy(false)" [disabled]="cursor.index===1 || state.loading()">Previous</button>
          <button mat-stroked-button (click)="pageBy(true)" [disabled]="!page.pageInfo.hasNextPage || state.loading()">Next</button>
          <button mat-button (click)="load()">Refresh</button></nav></footer>
      }
    </section></div>`
})
export class ContactPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly dialog = inject(MatDialog);
  readonly action = new ActionState();
  readonly cursor = new Cursor();
  readonly pageSize = signal(20);
  readonly state = new RequestState<Awaited<ReturnType<typeof contactService.list>>>();
  readonly filters = this.fb.group({ search:'',sort:'NAME' as ContactSort });
  readonly name = contactName;
  constructor() {
    this.filters.valueChanges.pipe(debounceTime(280),takeUntilDestroyed(inject(DestroyRef))).subscribe(() => { this.cursor.reset(); void this.load(); });
    void this.load();
  }
  load() { const {search,sort} = this.filters.getRawValue(); return this.state.load(signal => contactService.list(search.trim(),sort,this.pageSize(),this.cursor.current,signal)); }
  pageBy(next:boolean) { if(next) this.cursor.next(this.state.data()?.pageInfo.endCursor); else this.cursor.previous(); return this.load(); }
  async openCreate() {
    const changed = await firstValueFrom(this.dialog.open<ContactDialog, Contact | null, Contact>(ContactDialog,
      { ...formDialogConfig, data: null }).afterClosed());
    if (changed) { this.cursor.reset(); await this.load(); }
  }
  async openEdit(contact: Contact) {
    const changed = await firstValueFrom(this.dialog.open<ContactDialog, Contact, Contact>(ContactDialog,
      { ...formDialogConfig, data: contact }).afterClosed());
    if (changed) { this.cursor.reset(); await this.load(); }
  }
  remove(contact:Contact) {
    return this.action.run(async () => {
      if(!await confirm(this.dialog,'Delete contact',`Delete ${this.name(contact)} from your contacts?`,'Delete contact')) return;
      await contactService.remove(contact.id); this.cursor.reset(); await this.load();
    });
  }
}
