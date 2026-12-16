import { RowActions } from '@/shared/row-actions';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { openWizardRecipient } from '@/features/envelopes/wizard-recipient-dialog';
import { duplicateRecipientEmails, normalizedRecipientEmail } from '@/features/recipients/recipient-assignments';
import { editPlaceholder } from './placeholder-dialog';
import { openTemplateWizard } from './open-template-wizard';
import { ActionState, RequestKey } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { confirm, Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { PdfUploader } from '@/features/documents/pdf-uploader';
import { fileService, UploadedAsset } from '@/features/files/file-service';
import type { EnvelopeValidation, TemplateSummary } from '@/types/api';
import { templatePreparationService, TemplatePreparation, TemplateRecipient } from './template-preparation-service';
import { templateService } from './template-service';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule, RowActions, MatMenuModule,Feedback, Skeleton,Status,PdfUploader,WorkspaceIcon],changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./template-detail.html'
})
export class TemplateDetail {
  readonly id=inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private readonly fb=inject(NonNullableFormBuilder);
  private readonly router=inject(Router);
  private readonly dialog=inject(MatDialog);
  private readonly envelopeKey=new RequestKey();
  private readonly duplicateKey=new RequestKey();
  readonly state=new RequestState<TemplatePreparation>();
  readonly action=new ActionState();
  readonly asset=signal<UploadedAsset | undefined>(undefined);
  readonly validation=signal<EnvelopeValidation | undefined>(undefined);
  readonly form=this.fb.group({name:'',description:'',subject:'',message:'',signingMode:'PARALLEL' as TemplateSummary['signingMode'],status:'DRAFT' as TemplateSummary['status']});
  readonly envelope=this.fb.group({title:['',Validators.required],assignments:this.fb.array<ReturnType<TemplateDetail['assignment']>>([])});
  constructor(){void this.load();}
  private assignment(person:TemplateRecipient) {
    return this.fb.group({templateRecipientId:person.id, name:person.defaultName ?? '',email:[person.defaultEmail ?? '',Validators.email]});
  }
  load(){
    return this.state.load(async signal=>{
      const data=await templatePreparationService.get(this.id,signal);
      const template=data.template;
      this.form.reset({...template,description:template.description ?? '',message:template.message ?? ''});
      this.envelope.controls.title.reset(template.name);
      this.envelope.controls.assignments.clear();
      for(const person of data.recipients) this.envelope.controls.assignments.push(this.assignment(person));
      return data;
    });
  }
  save(template:TemplateSummary){
    return this.action.run(async()=>{
      const form=this.form.getRawValue();
      if(!form.name.trim() || !form.subject.trim()) throw new Error('Enter a template name and subject.');
      await templateService.update(this.id,{...form,name:form.name.trim(),subject:form.subject.trim(),expectedConfigurationVersion:template.configurationVersion});
      await this.load();
    });
  }
  attach(asset:UploadedAsset){return this.action.run(async()=>{await templatePreparationService.attach(this.id,asset.id);this.asset.set(undefined);await this.load();});}
  open(assetId:string){return this.action.run(async()=>{location.assign((await fileService.downloadUrl(assetId)).downloadUrl);});}
  async edit(person?:TemplateRecipient) {
    const data = this.state.data();
    if (data && await editPlaceholder(this.dialog, this.id, data.recipients, person)) await this.load();
  }
  async assignContact(person: TemplateRecipient, index: number) {
    const assignments = this.envelope.controls.assignments;
    const control = assignments.at(index);
    const { name, email } = control.getRawValue();
    const excludedEmails = assignments.getRawValue()
      .filter(item => item.templateRecipientId !== person.id).map(item => item.email);
    const value = await openWizardRecipient(this.dialog, {
      placeholder: person.roleName,
      recipient: { name, email, role: person.role },
      excludedEmails,
    });
    if (value) control.patchValue({name: value.name, email: value.email});
  }
  clearContact(index: number) {
    this.envelope.controls.assignments.at(index).patchValue({ name: '', email: '' });
  }
  duplicateEmail(email: string) {
    return duplicateRecipientEmails(this.envelope.controls.assignments.getRawValue()).has(normalizedRecipientEmail(email));
  }
  async continueSetup(data:TemplatePreparation) {
    const wizard = await openTemplateWizard(this.dialog,data);
    if (await firstValueFrom(wizard.afterClosed())) await this.load();
  }
  removeRecipient(person:TemplateRecipient){return this.action.run(async()=>{
    if(!await confirm(this.dialog,'Remove placeholder',`Remove ${person.roleName} and its working fields?`,'Remove placeholder'))return;
    await templatePreparationService.removeRecipient(this.id,person.id,{clearAssignedFields:true});await this.load();
  });}
  move(data:TemplatePreparation,index:number,next:number){return this.action.run(async()=>{
    const ids=data.recipients.map(person=>person.id); const [id]=ids.splice(index,1);ids.splice(next,0,id);
    await templatePreparationService.reorderRecipients(this.id,ids);await this.load();
  });}
  validate(){return this.action.run(async()=>{this.validation.set(await templateService.validate(this.id));});}
  duplicate(){return this.action.run(async()=>{
    const result=await templateService.duplicate(this.id,undefined,this.duplicateKey.get()); this.duplicateKey.clear();
    // Load the new resource through a route transition even when Angular would reuse this detail component.
    await this.router.navigateByUrl('/templates',{skipLocationChange:true});await this.router.navigate(['/templates',result.id]);
  });}
  remove(){return this.action.run(async()=>{
    if(!await confirm(this.dialog,'Delete template','Delete this reusable template?','Delete template'))return;
    await templateService.remove(this.id);await this.router.navigateByUrl('/templates');
  });}
  canReuse(data: TemplatePreparation) {
    const { title, assignments } = this.envelope.getRawValue();
    return data.template.status === 'ACTIVE' && !!title.trim() && !this.envelope.invalid &&
      !duplicateRecipientEmails(assignments).size &&
      data.recipients.every((person, index) => {
        const assignment = assignments[index];
        if (!assignment) return false;
        return !!(assignment.name.trim() && assignment.email.trim()) ||
          (person.role === 'CC' && !assignment.name.trim() && !assignment.email.trim());
      });
  }
  reuse(template:TemplateSummary){return this.action.run(async()=>{
    const {title,assignments}=this.envelope.getRawValue();
    if(!title.trim() || this.envelope.invalid)throw new Error('Enter an envelope title and valid recipient email addresses.');
    const recipientAssignments=assignments.filter(person=>person.name.trim() || person.email.trim());
    if(recipientAssignments.some(person=>!person.name.trim() || !person.email.trim()))throw new Error('Provide both a name and an email for each assigned placeholder.');
    if (duplicateRecipientEmails(recipientAssignments).size) throw new Error('Assign a different email to each placeholder.');
    const input={title:title.trim(),expectedConfigurationVersion:template.configurationVersion,recipientAssignments};
    const created=await templateService.createEnvelopeFromTemplate(this.id,input,this.envelopeKey.get(input));this.envelopeKey.clear();
    await this.router.navigate(['/envelopes',created.envelopeId,'setup']);
  });}
}
