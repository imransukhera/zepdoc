import { computed, signal } from '@angular/core';
import { ApiError, errorMessage } from '@/core/api-error';
import type { FieldInput, FieldOperation } from './field-service';
import { coalesceFieldOperations, FieldSaveScheduler } from './field-operation-queue';

export type EditorField = FieldInput & { id: string };
interface Batch { operations: FieldOperation[]; version: number; key: string }
interface ServerFields { fields: EditorField[]; structuralVersion: number }

const editableFieldData = (field: Record<string, unknown>): FieldInput => {
  const result: Record<string, unknown> = {
    recipientId: field['recipientId'],
    type: field['type'],
    pageNumber: field['pageNumber'],
    x: field['x'],
    y: field['y'],
    width: field['width'],
    height: field['height'],
  };
  for (const key of [
    'label', 'placeholder', 'required', 'readOnly', 'valueSource',
    'configuration', 'radioGroupId',
  ]) {
    if (Object.hasOwn(field, key)) result[key] = field[key];
  }
  return result as FieldInput;
};

const editableField = (field: EditorField): EditorField => ({
  id: field.id,
  ...editableFieldData(field as unknown as Record<string, unknown>),
});

const editableOperation = (operation: FieldOperation): FieldOperation => {
  if (operation.operation === 'UPDATE') {
    return { operation: 'UPDATE', field: editableField(operation.field) };
  }
  if (operation.operation === 'CREATE') {
    return {
      operation: 'CREATE',
      clientId: operation.clientId,
      field: editableFieldData(operation.field as unknown as Record<string, unknown>),
    };
  }
  return operation;
};

export class FieldSync {
  private readonly canonical = signal<EditorField[]>([]);
  private readonly waiting = signal<FieldOperation[]>([]);
  private readonly batch = signal<Batch | undefined>(undefined);
  private readonly scheduler = new FieldSaveScheduler();
  private version = 0;
  private running?: Promise<void>;
  private destroyed = false;
  readonly saving = signal(false);
  readonly error = signal('');
  readonly conflict = signal(false);
  readonly pending = computed(() => this.waiting().length > 0 || this.batch() !== undefined);
  readonly fields = computed(() => {
    const fields = new Map(this.canonical().map(field => [field.id, field]));
    for (const operation of [...(this.batch()?.operations ?? []), ...this.waiting()]) {
      if (operation.operation === 'CREATE') fields.set(operation.clientId, { ...operation.field, id: operation.clientId });
      if (operation.operation === 'UPDATE') fields.set(operation.field.id, operation.field);
      if (operation.operation === 'DELETE') fields.delete(operation.id);
    }
    return [...fields.values()];
  });

  constructor(private readonly save: (version: number, operations: FieldOperation[], key: string) => Promise<ServerFields>,
    private readonly uuid = () => crypto.randomUUID()) {}

  reset(fields: EditorField[], version: number) {
    this.scheduler.cancel();
    this.canonical.set(fields.map(editableField));
    this.version = version;
    this.waiting.set([]);
    this.batch.set(undefined);
    this.error.set('');
    this.conflict.set(false);
  }
  enqueue(operation: FieldOperation) {
    this.waiting.update(operations => coalesceFieldOperations(operations, editableOperation(operation)));
    if (!this.error()) this.scheduler.schedule(() => { void this.flush().catch(() => undefined); });
  }
  flush(): Promise<void> {
    this.scheduler.cancel();
    if (this.running) return this.running;
    this.running = this.drain().finally(() => { this.running = undefined; });
    return this.running;
  }
  resume() {
    if (!this.conflict() && this.pending() && !this.running) void this.flush().catch(() => undefined);
  }
  destroy() { this.destroyed = true; this.scheduler.cancel(); }
  private async drain() {
    if (this.conflict()) throw new Error(this.error());
    this.saving.set(true);
    this.error.set('');
    try {
      while (!this.destroyed && this.pending()) {
        let batch = this.batch();
        if (!batch) {
          const operations = this.waiting().slice(0,100);
          batch = { operations, version: this.version, key: this.uuid() };
          this.waiting.update(waiting => waiting.slice(operations.length));
          this.batch.set(batch);
        }
        const result = await this.save(batch.version, batch.operations, batch.key);
        if (this.destroyed) return;
        this.version = result.structuralVersion;
        // The backend persists the CREATE client UUID as the canonical field ID.
        this.canonical.set(result.fields.map(editableField));
        this.batch.set(undefined);
      }
    } catch (error) {
      if (!this.destroyed) {
        this.conflict.set(error instanceof ApiError && error.conflict);
        if (error instanceof ApiError && !error.conflict &&
          (error.status === 400 || error.status === 422 || error.code === 'BAD_USER_INPUT')) {
          const rejected = this.batch();
          if (rejected) {
            this.waiting.update(waiting => waiting.reduce(coalesceFieldOperations, rejected.operations));
            this.batch.set(undefined);
          }
        }
        this.error.set(this.conflict() ? 'The working configuration changed elsewhere. Your pending edits are still here.' : errorMessage(error));
      }
      throw error;
    } finally { this.saving.set(false); }
  }
}
