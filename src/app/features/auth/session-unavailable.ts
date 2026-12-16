import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { AuthState, destination } from '@/core/auth';

@Component({
  imports: [RouterLink, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel stack session-notice">
      <h1>We couldn’t check your session</h1>
      <p>Try again to reconnect to your Zep docx account.</p>
      <div><a mat-flat-button [routerLink]="retry">Try again</a></div>
    </section>
  `,
  styles: `.session-notice { width: min(100%, 560px); margin: 32px auto; } .session-notice h1 { font-size: 1.6rem; }`,
})
export class SessionUnavailable {
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly user = inject(AuthState).user();
  private readonly router = inject(Router);
  private readonly next = this.route.queryParamMap.get('next');
  protected readonly retry = this.user ? this.router.parseUrl(destination(this.user.role, this.next)) :
    this.router.createUrlTree(['/login'], { queryParams: { next: this.next } });
}

