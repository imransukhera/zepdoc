import { z } from "zod";
import type { SigningField } from "./signing-service";

export interface SignatureAppearance {
  artifactId: string;
  previewUrl: string | null;
  text?: string | null;
}

export interface FieldDraft {
  input: string | boolean | null;
  signature?: SignatureAppearance;
}

export interface FieldUpdate {
  fieldId: string;
  value?: string | number | boolean | null;
  signatureArtifactId?: string;
}

const email = z.email();
const date = z.iso.date();

export const isSignature = (field: SigningField) => field.type === "SIGNATURE" || field.type === "INITIALS";

export const isAssigned = (field: SigningField) => field.assignedToViewer === true;

export const canFill = (field: SigningField) =>
  isAssigned(field) && !field.readOnly && field.valueSource === "MANUAL" && field.status !== "SUBMITTED" && field.type !== "DATE_SIGNED";

export function initialDraft(field: SigningField): FieldDraft {
  return {
    input: typeof field.value === "boolean" ? field.value
      : typeof field.value === "string" || typeof field.value === "number" ? String(field.value)
      : null,
    ...(field.signatureArtifactId && {
      signature: { artifactId: field.signatureArtifactId, previewUrl: field.signaturePreviewUrl, text: field.signatureText },
    }),
  };
}

export function fieldOptions(field: SigningField): { value: string; label: string }[] {
  const options = field.configuration?.options;
  return Array.isArray(options) ? options.filter((option) =>
    option && typeof option === "object" && typeof option.value === "string" && typeof option.label === "string",
  ) : [];
}

export function fieldLabel(field: SigningField): string {
  if (field.label) return field.label;
  const label = field.type.toLowerCase().replaceAll("_", " ");
  return label[0].toUpperCase() + label.slice(1);
}

export function toUpdate(field: SigningField, draft: FieldDraft): FieldUpdate {
  if (isSignature(field) && draft.signature) return { fieldId: field.fieldId, signatureArtifactId: draft.signature.artifactId };
  const input = draft.input;
  const value = typeof input === "string" && !input.trim() ? null
    : field.type === "NUMBER" && input !== null ? Number(input) : input;
  return { fieldId: field.fieldId, value };
}

export function fieldError(field: SigningField, draft: FieldDraft): string | null {
  const { input } = draft;
  const { minimum, maximum, step, minLength, maxLength, pattern } = field.configuration ?? {};
  if (field.type === "ATTACHMENT") return "This field requires an attachment. Contact the sender.";
  if (isSignature(field)) return field.required && !draft.signature ? "Adopt your signature." : null;
  if (input === null || (typeof input === "string" && !input.trim())) {
    return field.required ? "This field is required." : null;
  }
  if (field.type === "EMAIL" && !email.safeParse(input).success) return "Enter a valid email address.";
  if (field.type === "DATE" && (typeof input !== "string" || !date.safeParse(input).success ||
      (typeof minimum === "string" && input < minimum) || (typeof maximum === "string" && input > maximum))) {
    return "Enter a valid date within the allowed range.";
  }
  if (field.type === "NUMBER") {
    const number = Number(input);
    if (!Number.isFinite(number) || (typeof minimum === "number" && number < minimum) ||
        (typeof maximum === "number" && number > maximum)) return "Enter a number within the allowed range.";
    if (typeof step === "number" && step > 0) {
      const ticks = (number - (typeof minimum === "number" ? minimum : 0)) / step;
      if (Math.abs(ticks - Math.round(ticks)) >= 1e-8) return `Use increments of ${step}.`;
    }
  }
  if (field.type === "DROPDOWN" && !fieldOptions(field).some(({ value }) => value === input)) return "Choose one of the listed options.";
  if (field.type === "RADIO" && input !== field.configuration?.optionValue) return "Choose a valid option.";
  if (typeof input === "string" && (field.type === "TEXT" || field.type === "TEXTAREA" || field.type === "FULL_NAME")) {
    if (typeof minLength === "number" && input.length < minLength) return `Enter at least ${minLength} characters.`;
    if (input.length > (typeof maxLength === "number" ? maxLength : 10_000)) return "This value is too long.";
    if (typeof pattern === "string") {
      try { if (!new RegExp(pattern).test(input)) return "Use the format requested by the sender."; }
      catch { return "The field format is unavailable. Contact the sender."; }
    }
  }
  return null;
}

export function fieldComplete(field: SigningField, draft: FieldDraft): boolean {
  if (fieldError(field, draft)) return false;
  if (isSignature(field)) return Boolean(draft.signature);
  if (field.type === "CHECKBOX") return draft.input === true;
  return draft.input !== null && (typeof draft.input !== "string" || Boolean(draft.input.trim()));
}

export function fieldProgress(fields: SigningField[], drafts: Record<string, FieldDraft>) {
  const groups = new Map<string, { field: SigningField; filled: number; required: boolean }>();
  const invalid: SigningField[] = [];
  for (const field of fields) {
    if (!canFill(field)) continue;
    const draft = drafts[field.fieldId];
    if (fieldError(field, draft)) invalid.push(field);
    const key = field.type === "RADIO" ? field.radioGroupId ?? field.fieldId : field.fieldId;
    const entry = groups.get(key);
    groups.set(key, { field: entry?.field ?? field, filled: (entry?.filled ?? 0) + Number(fieldComplete(field, draft)),
      required: Boolean(entry?.required || field.required) });
  }
  for (const group of groups.values()) if (group.filled > 1) invalid.push(group.field);
  const required = [...groups.values()].filter((group) => group.required);
  const missing = required.filter(({ filled }) => filled !== 1).map(({ field }) => field);
  return { total: required.length, completed: required.length - missing.length, missing, invalid };
}

export function displayedValue(field: SigningField, draft: FieldDraft) {
  const value = draft.input;
  if (field.type === "CHECKBOX" || field.type === "RADIO") {
    return value === true || (field.type === "RADIO" && value !== null) ? `✓ ${fieldLabel(field)}` : "";
  }
  if (typeof value !== "string") return "";
  if (field.type === "DROPDOWN") return fieldOptions(field).find((option) => option.value === value)?.label ?? value;
  if ((field.type === "DATE" || field.type === "DATE_SIGNED") && date.safeParse(value.slice(0, 10)).success) {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value.slice(0, 10)));
  }
  return value;
}
