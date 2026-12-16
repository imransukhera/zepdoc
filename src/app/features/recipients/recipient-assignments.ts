export interface RecipientContact {
  name: string;
  email: string;
}

export const normalizedRecipientEmail = (email: string) => email.trim().toLowerCase();

export function duplicateRecipientEmails(contacts: Iterable<RecipientContact>) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const contact of contacts) {
    const email = normalizedRecipientEmail(contact.email);
    if (!email) continue;
    if (seen.has(email)) duplicates.add(email);
    seen.add(email);
  }
  return duplicates;
}

