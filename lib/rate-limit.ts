type Bucket = number[];

const buckets = new Map<string, Bucket>();

export function rateLimit(scope: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [key, values] of buckets) {
      if (values.every((time) => now - time >= windowMs)) buckets.delete(key);
    }
  }
  const values = (buckets.get(scope) ?? []).filter((time) => now - time < windowMs);
  if (values.length >= limit) {
    buckets.set(scope, values);
    return false;
  }
  values.push(now);
  buckets.set(scope, values);
  return true;
}

export function clientScope(request: Request, scope: string): string {
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  return `${scope}:${forwarded || "local"}`;
}
