import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

type SkeletonLayout = 'table' | 'list' | 'form' | 'document' | 'metrics' | 'chart' | 'summary' | 'heading';

@Component({
  selector: 'zep-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './skeleton.html',
  styleUrl: './skeleton.scss',
})
export class Skeleton {
  readonly layout = input.required<SkeletonLayout>();
  readonly label = input.required<string>();
  readonly rows = input(3);
  readonly columns = input(4);
  protected readonly rowIndexes = computed(() => Array.from({ length: this.rows() }, (_, index) => index));
  protected readonly columnIndexes = computed(() => Array.from({ length: this.columns() }, (_, index) => index));
}
