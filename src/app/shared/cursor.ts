export class Cursor {
  private history: (string | undefined)[] = [undefined];
  get index() { return this.history.length; }
  get current() { return this.history.at(-1); }
  reset() { this.history = [undefined]; }
  next(value: string | null | undefined) { if (value) this.history.push(value); }
  previous() { if (this.history.length > 1) this.history.pop(); }
}
