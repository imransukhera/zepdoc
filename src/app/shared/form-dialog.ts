import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { WorkspaceIcon } from '@/layouts/workspace-icon';
import { ActionState } from './action-state';
import { Feedback } from './ui';

export const formDialogConfig = { width: '576px', maxWidth: 'calc(100vw - 24px)', maxHeight: 'calc(100dvh - 28px)', panelClass: 'zep-form-panel' };

@Component({
  selector: 'zep-form-dialog',
  imports: [MatDialogModule, MatButtonModule, WorkspaceIcon, Feedback],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="form-dialog" novalidate (submit)="submit($event)">
      <header class="form-dialog-heading">
        <div><h2 mat-dialog-title>{{ title() }}</h2>
          @if (description()) { <p>{{ description() }}</p> }
        </div>
        <button type="button" mat-icon-button class="form-dialog-close" aria-label="Close dialog" (click)="close()" [disabled]="busy()">
          <zep-icon name="close"/>
        </button>
      </header>
      <mat-dialog-content class="form-dialog-content">
        <ng-content/>
        <zep-feedback [error]="error()" [loading]="busy()"/>
      </mat-dialog-content>
      <mat-dialog-actions align="end" class="form-dialog-actions">
        <button mat-stroked-button type="button" (click)="close()" [disabled]="busy()">Cancel</button>
        <button mat-flat-button type="submit" [disabled]="disabled() || busy()" [attr.aria-busy]="busy()">
          @if (busy()) { <span class="dialog-button-spinner" aria-hidden="true"></span><span>Saving…</span> }
          @else { {{ submitLabel() }} }
        </button>
      </mat-dialog-actions>
    </form>`,
})
export class FormDialog {
  private readonly dialog = inject(MatDialogRef);
  readonly title = input.required<string>();
  readonly description = input('');
  readonly submitLabel = input('Save changes');
  readonly busy = input(false);
  readonly disabled = input(false);
  readonly error = input('');
  readonly submitted = output<void>();

  submit(event: Event) {
    event.preventDefault();
    if (!this.busy() && !this.disabled()) this.submitted.emit();
  }
  close() { if (!this.busy()) this.dialog.close(); }
}

/** Keep the dialog and its inputs available after a failed request. */
export class DialogMutation<Result> extends ActionState {
  constructor(private readonly dialog: Pick<MatDialogRef<unknown, Result>, 'disableClose' | 'close'>) { super(); }
  save(mutation: () => Promise<Result>) {
    return this.run(async () => {
      this.dialog.disableClose = true;
      try { this.dialog.close(await mutation()); }
      finally { this.dialog.disableClose = false; }
    });
  }
}

