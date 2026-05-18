import { type RateLimiter, type RateLimitInput, type RateLimitResult } from "./types.js";

export type InMemoryRateLimiterOptions = {
  limit: number;
  windowMs: number;
};

type Bucket = {
  resetAtMs: number;
  count: number;
};

export class InMemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly options: InMemoryRateLimiterOptions) {}

  async check(input: RateLimitInput): Promise<RateLimitResult> {
    const nowMs = input.occurredAt.getTime();
    const existingBucket = this.buckets.get(input.key);
    const bucket =
      existingBucket && existingBucket.resetAtMs > nowMs
        ? existingBucket
        : {
            count: 0,
            resetAtMs: nowMs + this.options.windowMs
          };

    if (bucket.count >= this.options.limit) {
      this.buckets.set(input.key, bucket);

      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAtMs - nowMs) / 1000))
      };
    }

    bucket.count += 1;
    this.buckets.set(input.key, bucket);

    return {
      allowed: true
    };
  }
}
