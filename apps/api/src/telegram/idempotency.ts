import { type IdempotencyStore } from "./types.js";

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly keys = new Set<string>();

  async has(key: string): Promise<boolean> {
    return this.keys.has(key);
  }

  async mark(key: string): Promise<void> {
    this.keys.add(key);
  }
}
