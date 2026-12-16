import type { Routes } from '@angular/router';
import { editorGuard } from '@/features/fields/editor-guard';
import { TemplateDetail } from './template-detail';
import { TemplateList } from './template-list';
import { TemplateReview } from './template-review';

export const templateRoutes: Routes = [
  { path: '', pathMatch: 'full', component: TemplateList },
  {
    path: ':id/prepare',
    loadComponent: () => import('@/features/fields/editor').then(module => module.Editor),
    data: { template: true },
    canDeactivate: [editorGuard],
  },
  { path: ':id/review', component: TemplateReview },
  { path: ':id', component: TemplateDetail },
];

