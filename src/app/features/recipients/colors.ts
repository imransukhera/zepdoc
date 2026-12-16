export const recipientColors = ['#087b65','#225db9','#6646b3','#91510b','#a32065','#08718e','#ad353d','#3c702d'] as const;

export function recipientColor(index?: number | null) {
  return recipientColors[(index ?? 0) % recipientColors.length] ?? recipientColors[0];
}
