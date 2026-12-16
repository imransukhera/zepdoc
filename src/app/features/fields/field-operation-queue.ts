import type { FieldOperation } from "./field-service";

export const FIELD_SAVE_DEBOUNCE_MS = 800;
export const FIELD_SAVE_MAX_WAIT_MS = 3_000;

export class FieldSaveScheduler {
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private onFlush: (() => void) | null = null;

  schedule(onFlush: () => void): void {
    this.onFlush = onFlush;
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.flush(), FIELD_SAVE_DEBOUNCE_MS);
    if (this.maxWaitTimer === null) {
      this.maxWaitTimer = setTimeout(() => this.flush(), FIELD_SAVE_MAX_WAIT_MS);
    }
  }

  cancel(): void {
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    if (this.maxWaitTimer !== null) clearTimeout(this.maxWaitTimer);
    this.debounceTimer = null;
    this.maxWaitTimer = null;
  }

  private flush(): void {
    this.cancel();
    this.onFlush?.();
  }
}

export function coalesceFieldOperations(
  operations: FieldOperation[],
  next: FieldOperation,
): FieldOperation[] {
  const result = [...operations];
  if (next.operation === "CREATE") {
    const existing = result.findIndex(
      (operation) => operation.operation === "CREATE" && operation.clientId === next.clientId,
    );
    if (existing >= 0) result[existing] = next;
    else result.push(next);
    return result;
  }

  const id = next.operation === "UPDATE" ? next.field.id : next.id;
  const pendingCreate = result.findIndex(
    (operation) => operation.operation === "CREATE" && operation.clientId === id,
  );
  if (pendingCreate >= 0) {
    if (next.operation === "DELETE") return result.filter((_, index) => index !== pendingCreate);
    const create = result[pendingCreate];
    if (create?.operation === "CREATE") {
      const { id: clientId, ...field } = { ...create.field, ...next.field };
      result[pendingCreate] = { ...create, clientId, field };
    }
    return result;
  }

  const existing = result.findIndex((operation) =>
    operation.operation !== "CREATE" &&
    (operation.operation === "UPDATE" ? operation.field.id : operation.id) === id,
  );
  if (existing >= 0) {
    if (result[existing]?.operation === "DELETE") return result;
    result[existing] = next;
  } else {
    result.push(next);
  }
  return result;
}
