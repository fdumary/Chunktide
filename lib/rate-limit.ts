const buckets = new Map<string, number[]>();

export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "local";
}

export function rateLimit(key: string, limit: number, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 5000) {
    for (const [name, times] of buckets) {
      if (!times.length || now - times[times.length - 1] > windowMs) buckets.delete(name);
    }
  }
  return true;
}
