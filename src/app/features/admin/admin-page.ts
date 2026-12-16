import { RowActions } from '@/shared/row-actions';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { debounceTime } from 'rxjs';
import { Cursor } from '@/shared/cursor';
import { RequestState } from '@/shared/request-state';
import { Feedback, Status, ThemeToggle } from '@/shared/ui';
import { adminApi } from './admin-api';
import { AdminCount } from './admin-count';
import { AdminAccess, AdminAuditFilters, AdminAuditPage, AdminAuditSummary, AdminIdentity, AdminPage as Page, AdminRecordedActivity,
  AdminSession, AdminUser, SessionsInput, UsersInput, accountStatuses, auditCategories, roles, sessionStatuses, userSorts, verificationOptions } from './admin-contract';

@Component({
  standalone:true,imports:[MatButtonModule,MatDialogModule],changeDetection:ChangeDetectionStrategy.OnPush,
  template:`<h2 mat-dialog-title>{{data.title}}</h2><mat-dialog-content><dl>
    @for(item of data.details;track item.label){<dt><strong>{{item.label}}</strong></dt><dd>{{item.value || 'Unavailable'}}</dd>}
    </dl></mat-dialog-content><mat-dialog-actions align="end"><button mat-button mat-dialog-close>Close</button></mat-dialog-actions>`
})
export class AdminDetailsDialog {
  readonly data:{title:string;details:{label:string;value:string | null}[]}=inject(MAT_DIALOG_DATA);
}

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule, RowActions, MatMenuModule,Feedback,Status,ThemeToggle,AdminCount],
  changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./admin-page.html',
})
export class AdminPage {
  private readonly route=inject(ActivatedRoute).snapshot;
  private readonly fb=inject(NonNullableFormBuilder);
  private readonly dialog=inject(MatDialog);
  readonly section=this.route.data['section'] as 'overview'|'users'|'user'|'sessions'|'activity'|'settings';
  readonly userId=this.route.paramMap.get('userId') ?? undefined;
  readonly access=new RequestState<AdminAccess>();
  readonly user=new RequestState<AdminUser>();
  readonly users=new RequestState<Page<AdminUser>>();
  readonly sessions=new RequestState<Page<AdminSession>>();
  readonly identities=new RequestState<Page<AdminIdentity>>();
  readonly activity=new RequestState<AdminAuditPage>();
  readonly summary=new RequestState<AdminAuditSummary>();
  readonly page=signal(1);
  readonly identityPage=signal(1);
  readonly cursor=new Cursor();
  readonly timezone=signal(this.readZone());
  readonly categories=auditCategories;
  readonly roles=roles;
  readonly accountStatuses=accountStatuses;
  readonly sessionStatuses=sessionStatuses;
  readonly userSorts=userSorts;
  readonly verificationOptions=verificationOptions;
  readonly filters=this.fb.group({
    search:'',role:'' as ''|UsersInput['role'], status:'' as ''|UsersInput['status'],verification:'' as ''|UsersInput['verification'],
    sort:'NEWEST' as UsersInput['sort'], sessionStatus:'' as ''|SessionsInput['status'],
    from:'',to:'',category:'' as ''|AdminAuditFilters['category'],eventType:'',
    outcome:'' as ''|AdminAuditFilters['outcome'],relationship:'' as ''|AdminAuditFilters['relationship'],
  });
  constructor(){
    this.filters.valueChanges.pipe(debounceTime(300),takeUntilDestroyed(inject(DestroyRef))).subscribe(()=>{
      this.page.set(1);this.cursor.reset();this.load();
    });
    void this.access.load(signal=>adminApi.access(signal));
    this.load();
  }
  get title(){return {overview:'Administration',users:'Users',user:'User details',sessions:'Sessions',activity:'Audit activity',settings:'Admin settings'}[this.section];}
  load(){
    const value=this.filters.getRawValue();
    const page=this.page(),pageSize=20,search=value.search.trim() || undefined,userId=this.userId;
    if(this.section==='overview')void this.users.load(signal=>adminApi.users({page:1,pageSize:5},signal));
    if(this.section==='users')void this.users.load(signal=>adminApi.users({page,pageSize,search,role:value.role || undefined,status:value.status || undefined,
      sort:value.sort,verification:value.verification || undefined,createdFrom:value.from || undefined,createdThrough:value.to || undefined},signal));
    if(this.section==='sessions')void this.sessions.load(signal=>adminApi.sessions({page,pageSize,search,status:value.sessionStatus || undefined},signal,userId));
    if(this.section==='user' && userId){
      void this.user.load(signal=>adminApi.user(userId,signal));this.loadIdentities();
    }
    if(this.section==='activity'){
      const window={from:value.from ? new Date(value.from + "T00:00:00+05:00").toISOString() : undefined,
        to:value.to ? new Date(value.to + "T23:59:59.999+05:00").toISOString() : undefined};
      void this.activity.load(signal=>adminApi.auditLog({...window,after:this.cursor.current,category:value.category || undefined, outcome:value.outcome || undefined,
        eventType:value.eventType.trim() || undefined,relationship:value.relationship || undefined},signal,userId,!userId));
      if(userId)void this.summary.load(signal=>adminApi.auditSummary(userId,window,signal));
    }
  }
  loadIdentities(){const id=this.userId;if(id)void this.identities.load(signal=>adminApi.identities(id,{page:this.identityPage(),pageSize:15},signal));}
  identityBy(direction:number){this.identityPage.update(value=>value+direction);this.loadIdentities();}
  move(direction:number){this.page.update(value=>value+direction);this.load();}
  auditBy(next:boolean){if(next)this.cursor.next(this.activity.data()?.pageInfo.endCursor);else this.cursor.previous();this.load();}
  sessionDetail(item:AdminSession){
    this.dialog.open(AdminDetailsDialog,{data:{title:'Session details',details:[
      {label:'Account',value:item.user.email},{label:'Status',value:item.status},{label:'Browser',value:item.browser},
      {label:'Operating system',value:item.operatingSystem},{label:'Masked IP',value:item.maskedIp},
      {label:'Created',value:this.format(item.createdAt)},{label:'Expires',value:this.format(item.expiresAt)},{label:'Revoked',value:this.format(item.revokedAt)},
    ]}});
  }
  auditDetail(item:AdminRecordedActivity){
    this.dialog.open(AdminDetailsDialog,{data:{title:item.title,details:[
      {label:'Event',value:item.eventType},{label:'Category',value:item.category},{label:'Outcome',value:item.outcome},
      {label:'Recorded at',value:this.format(item.createdAt)},{label:'Actor type',value:item.actorType},{label:'Entity type',value:item.entityType},
      {label:'Provider',value:item.provider},{label:'Platform',value:item.platform},
    ]}});
  }
  format(value:string|null){return value?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:this.timezone()}).format(new Date(value)):null;}
  setZone(value:string){const zone=value==='UTC'?'UTC':'Asia/Karachi';this.timezone.set(zone);try{localStorage.setItem('zep-angular-admin-zone',zone);}catch{/* Keep the in-memory selection. */}}
  private readZone(){try{return localStorage.getItem('zep-angular-admin-zone')==='UTC'?'UTC':'Asia/Karachi';}catch{return 'Asia/Karachi';}}
}
