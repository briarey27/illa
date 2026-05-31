import { type IdempotencyStore } from "./types.js";

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly keys = new Set<string>();

  async claim(key: string): Promise<boolean> {
    if (this.keys.has(key)) {
      return false;
    }

    this.keys.add(key);

    return true;
  }
}
