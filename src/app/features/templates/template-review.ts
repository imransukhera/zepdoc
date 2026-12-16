import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { ActionState } from '@/shared/action-state';
import { RequestState } from '@/shared/request-state';
import { Feedback, Status } from '@/shared/ui';
import { Skeleton } from '@/shared/skeleton';
import { WizardStepper } from '@/shared/wizard-stepper';
import type { EnvelopeValidation } from '@/types/api';
import { compactTemplateSteps, templateSteps } from './open-template-wizard';
import { TemplatePreparation, templatePreparationService } from './template-preparation-service';
import { templateService } from './template-service';

@Component({
  imports: [RouterLink, MatButtonModule, WorkspaceIcon, WizardStepper, Feedback, Skeleton, Status],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../../shared/wizard-shell.scss', './template-wizard.scss'],
  styles: `
    .review-shell { width: 100%; min-width: 0; }
    .review-shell .wizard-shell { max-height: none; margin-top: 12px; border: 1px solid var(--line); border-radius: 20px; box-shadow: var(--workspace-card-shadow, var(--shadow)); }
    .ready { color: var(--positive); margin: 14px 0 0; }
    .review-issues { padding-inline-start: 20px; font-size: .86rem; }
  `,
  template: `
    <section class="review-shell">
      <a class="back-link" routerLink="/templates">&larr; All templates</a>
      <div class="wizard-shell">
        <header class="wizard-top">
          <span class="wizard-mark"><zep-icon name="template"/></span>
          <div class="wizard-title"><h1>Review template</h1><p>{{ state.data()?.preparation?.template?.name }}</p></div>
          @if (state.data(); as data) { <zep-status [value]="data.preparation.template.status"/> }
        </header>
        <zep-wizard-stepper class="wizard-progress" [steps]="steps" [compactSteps]="compactSteps" [step]="4" label="Template setup steps"/>
        <div class="wizard-body">
          <zep-feedback [error]="state.error() || action.error()"/>
          @if (state.loading() && !state.data()) { <zep-skeleton layout="summary" label="Loading template review details"/> }
          @if (state.data(); as data) {
            <div class="template-file">
              <span class="wizard-mark"><zep-icon name="document"/></span>
              <div>
                <strong>{{ data.preparation.document?.name || 'Source PDF required' }}</strong>
                <small>{{ data.preparation.recipients.length }} placeholders &middot; {{ data.preparation.fields.length }} fields</small>
              </div>
            </div>
            @if (data.preparation.template.status === 'ARCHIVED') {
              <p class="wizard-copy">This template is archived.</p>
            } @else if (data.validation.valid) {
              <p class="ready">The template is ready to use.</p>
            } @else {
              <p class="notice error">Resolve these issues before saving the template.</p>
            }
            @if (data.validation.errors.length || data.validation.warnings.length) {
              <ul class="review-issues">
                @for (issue of data.validation.errors.concat(data.validation.warnings); track $index) { <li>{{ issue.message }}</li> }
              </ul>
            }
          }
        </div>
        <footer class="wizard-footer">
          <a mat-stroked-button [routerLink]="['/templates', id, 'prepare']" [queryParams]="{setup:'1'}">Back to preparation</a>
          @if (state.error() || action.error()) { <button mat-button type="button" (click)="load()" [disabled]="state.loading() || action.busy()">Refresh review</button> }
          @if (state.data()?.preparation?.template?.status === 'ACTIVE') {
            <a mat-flat-button [routerLink]="['/templates', id]">Open template</a>
          } @else {
            <button mat-flat-button type="button" (click)="save()" [disabled]="!canSave()" [attr.aria-busy]="action.busy()">
              @if (action.busy()) { Saving&hellip; } @else { Save template }
            </button>
          }
        </footer>
      </div>
    </section>
  `,
})
export class TemplateReview {
  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  private readonly router = inject(Router);
  protected readonly state = new RequestState<{ preparation: TemplatePreparation; validation: EnvelopeValidation }>();
  protected readonly action = new ActionState();
  protected readonly steps = templateSteps;
  protected readonly compactSteps = compactTemplateSteps;

  constructor() { void this.load(); }

  protected load() {
    this.action.error.set('');
    return this.state.load(async signal => {
      const preparation = await templatePreparationService.get(this.id, signal);
      const validation = await templateService.validate(this.id, signal);
      if (validation.configurationVersion !== preparation.template.configurationVersion) {
        throw new Error('The template changed during review. Refresh to see the latest version.');
      }
      return { preparation, validation };
    });
  }

  protected canSave() {
    const data = this.state.data();
    return data?.preparation.template.status === 'DRAFT' && data.validation.valid &&
      !this.action.busy() && !this.state.loading() && !this.state.error() && !this.action.error();
  }

  protected save() {
    const data = this.state.data();
    if (!this.canSave() || !data) return;
    return this.action.run(async () => {
      await templateService.update(this.id, { status: 'ACTIVE', expectedConfigurationVersion: data.validation.configurationVersion });
      await this.router.navigate(['/templates', this.id]);
    });
  }
}

