import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { OverviewMetrics } from './dashboard-service';

type Day = OverviewMetrics['days'][number];
const series = [
  { key: 'created', label: 'Created', color: 'var(--chart-created)', dash: null },
  { key: 'sent', label: 'Sent', color: 'var(--chart-sent)', dash: '5 4' },
  { key: 'completed', label: 'Completed', color: 'var(--chart-completed)', dash: null },
] as const;
const width = 760;
const height = 228;
const verticalPadding = 6;

@Component({
  selector:'zep-dashboard-chart',standalone:true,imports:[DatePipe],changeDetection:ChangeDetectionStrategy.OnPush,
  template: `<div class="chart-stack">
  <div class="chart-grid">
    <div class="chart-legend">
      @for (item of series; track item.key) {
        <span><i aria-hidden="true" [class]="'chart-key ' + item.key"></i>{{ item.label }}</span>
      }
    </div>

    @if (days().length) {
      <div class="chart-y" aria-hidden="true">
        @for (tick of plot().ticks; track tick.value) {
          <span [style.top.%]="tick.y / height * 100">{{ tick.value }}</span>
        }
      </div>
      <div class="chart-visual">
        <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" preserveAspectRatio="none" role="img"
          aria-label="Daily created, sent, and completed documents"
          (pointermove)="inspect($event)" (pointerleave)="selected.set(undefined)">
          @for (tick of plot().ticks; track tick.value) {
            <line x1="0" [attr.x2]="width" [attr.y1]="tick.y" [attr.y2]="tick.y" class="chart-gridline"/>
          }
          @for (item of plot().curves; track item.key) {
            @if (item.key === 'created') {
              <path [attr.d]="item.area" [attr.fill]="item.color" fill-opacity=".08"/>
            }
            <path [attr.d]="item.path" fill="none" [attr.stroke]="item.color" [attr.stroke-dasharray]="item.dash"
              stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
          }
          @if (active(); as item) {
            <line [attr.x1]="selectedX()" [attr.x2]="selectedX()" y1="0" [attr.y2]="height" class="chart-crosshair"/>
            @for (line of series; track line.key) {
              <line [attr.x1]="selectedX()" [attr.x2]="selectedX()" [attr.y1]="pointY(item[line.key])"
                [attr.y2]="pointY(item[line.key])" [attr.stroke]="line.color" stroke-width="7"
                stroke-linecap="round" vector-effect="non-scaling-stroke"/>
            }
          }
        </svg>

        @if (active(); as item) {
          <div class="chart-tooltip">
            <strong>{{ (item.day + 'T00:00:00Z') | date:'MMM d':'UTC' }}</strong>
            @for (line of series; track line.key) {
              <span><i aria-hidden="true" [class]="'chart-key ' + line.key"></i>{{ line.label }}</span>
              <span class="chart-value">{{ item[line.key] }}</span>
            }
          </div>
        }

        <div class="chart-x" aria-hidden="true">
          @for (label of plot().labels; track label.index) {
            <span [style.left.%]="label.x / width * 100" [class.chart-label-start]="label.x === 0"
              [class.chart-label-end]="label.x === width" [class.chart-label-extra]="!label.compact">
              {{ (label.day + 'T00:00:00Z') | date:'MMM d':'UTC' }}
            </span>
          }
        </div>
      </div>
    }
  </div>
  @if (days().length) {
    <details class="chart-data">
      <summary>View daily totals</summary>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Daily envelope totals"><table>
        <thead><tr><th scope="col">Date</th><th scope="col">Created</th><th scope="col">Sent</th><th scope="col">Completed</th></tr></thead>
        <tbody>@for (day of days(); track day.day) {
          <tr><td>{{ (day.day + 'T00:00:00Z') | date:'mediumDate':'UTC' }}</td><td>{{ day.created }}</td><td>{{ day.sent }}</td><td>{{ day.completed }}</td></tr>
        }</tbody>
      </table></div>
    </details>
  } @else { <p class="table-empty">No activity for this period.</p> }
</div>`,
  styles: [`:host {
  --chart-created:light-dark(#1d4ed8,#93c5fd);
  --chart-sent:light-dark(#b45309,#fbbf24);
  --chart-completed:var(--primary);
  display:block;
  min-width:0;
}
.chart-stack { display:grid; gap:.75rem; container-type:inline-size; }
.chart-grid { display:grid; grid-template-columns:max-content minmax(0,1fr); gap:.65rem .55rem; }
.chart-legend { grid-column:2; display:flex; flex-wrap:wrap; gap:.3rem .9rem; color:var(--muted); font-size:.78rem; }
.chart-legend span,.chart-tooltip span { display:inline-flex; align-items:center; gap:.32rem; }
.chart-key { display:inline-block; width:15px; height:2px; flex:none; border-radius:2px; }
.chart-key.created { background:var(--chart-created); }
.chart-key.sent { background:repeating-linear-gradient(90deg,var(--chart-sent) 0 4px,transparent 4px 7px); }
.chart-key.completed { background:var(--chart-completed); }
.chart-y,.chart-visual svg { height:clamp(165px,42cqi,228px); }
.chart-y,.chart-x { position:relative; color:var(--muted); font-size:.72rem; font-variant-numeric:tabular-nums; }
.chart-y { min-width:2ch; text-align:right; }
.chart-y span { position:absolute; inset-inline-end:0; transform:translateY(-50%); }
.chart-y span:first-child { position:relative; display:block; }
.chart-visual { min-width:0; position:relative; }
.chart-visual svg { display:block; width:100%; overflow:visible; }
.chart-gridline { stroke:var(--line); stroke-dasharray:3 4; }
.chart-crosshair { stroke:var(--muted); stroke-dasharray:3 3; opacity:.65; }
.chart-x { min-height:1.1rem; margin-top:.32rem; }
.chart-x span { position:absolute; white-space:nowrap; transform:translateX(-50%); }
.chart-x .chart-label-start { transform:none; }
.chart-x .chart-label-end { transform:translateX(-100%); }
.chart-tooltip {
  position:absolute;
  top:8px;
  right:8px;
  display:grid;
  grid-template-columns:1fr auto;
  gap:.18rem .75rem;
  padding:.55rem .65rem;
  border:1px solid var(--line);
  border-radius:8px;
  background:var(--surface);
  box-shadow:var(--shadow);
  font-size:.76rem;
  pointer-events:none;
}
.chart-tooltip strong { grid-column:1 / -1; margin-bottom:.1rem; }
.chart-tooltip .chart-value { justify-content:flex-end; font-variant-numeric:tabular-nums; }
.chart-data summary { cursor:pointer; color:var(--primary); font-size:.8rem; width:fit-content; }
.chart-data .table-scroll { margin-top:.65rem; max-height:250px; overflow:auto; }
@container (max-width:430px) {
  .chart-x .chart-label-extra { display:none; }
}`]
})
export class DashboardChart {
  readonly days = input.required<Day[]>();
  readonly series = series;
  readonly width = width;
  readonly height = height;
  readonly selected = signal<number | undefined>(undefined);
  readonly active = computed(() => this.days()[this.selected() ?? -1]);
  readonly selectedX = computed(() => this.x(this.selected() ?? 0,this.days().length));
  readonly plot = computed(() => {
    const days = this.days();
    const max = Math.max(0, ...days.flatMap(day => series.map(item => day[item.key])));
    const step = Math.max(1, Math.ceil(max / 4));
    const limit = step * 4;
    const ticks = Array.from({ length: 5 }, (_, index) => {
      const value = limit - index * step;
      return { value, y: this.y(value, limit) };
    });
    const intervals = Math.min(6, Math.max(0, days.length - 1));
    const labels = days.length ? Array.from({ length: intervals + 1 }, (_, tick) => {
      const index = intervals ? Math.round(tick * (days.length - 1) / intervals) : 0;
      return {
        index,
        day: days[index].day,
        x: this.x(index, days.length),
        compact: tick === 0 || tick === Math.floor(intervals / 2) || tick === intervals,
      };
    }) : [];
    const baseline = this.y(0, limit);
    const curves = series.map(item => {
      const points = days.map((day,index) => ({x:this.x(index,days.length),y:this.y(day[item.key],limit)}));
      const first = points[0];
      if(!first) return {...item,path:'',area:''};
      let path = `M ${first.x} ${first.y}`;
      if(points.length === 1) path += ` L ${first.x+2} ${first.y}`;
      for (let i=1;i<points.length;i++) {
        const previous=points[i-1], current=points[i], mid=(previous.x+current.x)/2;
        path += ` C ${mid} ${previous.y}, ${mid} ${current.y}, ${current.x} ${current.y}`;
      }
      return {...item,path,area:`${path} L ${points[points.length-1].x} ${baseline} L ${first.x} ${baseline} Z`};
    });
    return { ticks, limit, labels, curves };
  });
  private x(index:number,count:number) { return count <= 1 ? width/2 : index*width/(count-1); }
  pointY(value: number) { return this.y(value, this.plot().limit); }
  private y(value: number, limit: number) {
    return verticalPadding + (height - verticalPadding * 2) * (1 - value / limit);
  }
  inspect(event:PointerEvent) {
    const bounds=(event.currentTarget as SVGSVGElement).getBoundingClientRect();
    const ratio=Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width));
    this.selected.set(Math.round(ratio*(this.days().length-1)));
  }
}
