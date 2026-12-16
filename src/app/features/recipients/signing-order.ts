import { CdkDrag, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import type { RecipientRole } from '@/types/api';

interface SigningOrderRow {
  id: string;
  role: RecipientRole;
}

export function signingOrderRecipients<T extends SigningOrderRow>(rows: readonly T[]) {
  return rows.filter(row => row.role !== 'CC');
}

export function signingOrderNeighbor(rows: readonly SigningOrderRow[], index: number, direction: -1 | 1) {
  if (!rows[index] || rows[index].role === 'CC') return -1;
  for (let next = index + direction; next >= 0 && next < rows.length; next += direction) {
    if (rows[next].role !== 'CC') return next;
  }
  return -1;
}

export function signingOrderAfterMove(rows: readonly SigningOrderRow[], from: number, to: number) {
  const ids = signingOrderRecipients(rows).map(row => row.id);
  const source = ids.indexOf(rows[from]?.id);
  const target = ids.indexOf(rows[to]?.id);
  if (source < 0 || target < 0 || source === target) return undefined;
  moveItemInArray(ids, source, target);
  return ids;
}

export function canSortSigningRow(index: number, _drag: CdkDrag, list: CdkDropList<readonly SigningOrderRow[]>) {
  return !!list.data[index] && list.data[index].role !== 'CC';
}

