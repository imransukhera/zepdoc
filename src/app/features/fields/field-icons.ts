import type { DocumentFieldType } from '@/types/api';

const calendar = 'M5.5 5.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM7 3.5v4M17 3.5v4M3.5 10h17';

export const fieldIconPaths: Record<DocumentFieldType, string> = {
  SIGNATURE: 'M4 18h16M5 15c2.5-5 4-8 5.5-8 2 0-1.5 8 1.5 8 2 0 2.5-4 4-4 1.2 0 2 1.2 3 3',
  INITIALS: 'M5 19h14M6.5 15.5l3-8 3 8M14.5 11.5l2-4 2 4',
  TEXT: 'M5 6h14M12 6v12M8.5 18h7',
  TEXTAREA: 'M5 6h14M5 10h14M5 14h10M5 18h7',
  NUMBER: 'M9 5 7 19M17 5l-2 14M4.5 9h15M3.5 15h15',
  DATE: calendar + 'M8 14h2M14 14h2M8 17h2',
  CHECKBOX: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 12l2.5 2.5L16 9',
  RADIO: 'M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0z',
  DROPDOWN: 'M5 7h14M5 12h14M5 17h10M18 15l2 2 2-2',
  FULL_NAME: 'M9 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0zM5.5 19c.8-4 3.2-6 6.5-6s5.7 2 6.5 6',
  EMAIL: 'M5.5 5.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM4 7l8 6 8-6',
  DATE_SIGNED: calendar + 'M9.5 15l2 2 5-5',
  ATTACHMENT: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
};

export function fieldPlacementCursor(type: DocumentFieldType, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect x="11" y="10" width="20" height="20" rx="5" fill="${color}" stroke="#fff"/>
    <path transform="translate(12.5 11.5) scale(.7)" d="${fieldIconPaths[type]}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M2 2v15l4-4 3 6 3-1.5-3-6h6z" fill="#fff" stroke="#172534" stroke-width="1.4" stroke-linejoin="round"/>
  </svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 2 2, crosshair`;
}
