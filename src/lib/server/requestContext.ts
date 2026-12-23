import { createHash, randomUUID } from "node:crypto";

export function getRequestId(request: Request): string {
  const header = request.headers.get("x-request-id")?.trim();
  if (header && header.length > 0 && header.length <= 80) return header;
  return randomUUID();
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  return vercelIp || null;
}

export function hashIp(ip: string | null): string | undefined {
  if (!ip) return undefined;
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export function hashPayload(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}
