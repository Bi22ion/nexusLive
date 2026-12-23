import { createHmac, timingSafeEqual } from "node:crypto";

export function getWebhookSecret(): { secret: string | null; variable: string } {
  const primary = process.env.PAYMENT_WEBHOOK_SECRET?.trim();
  if (primary && primary.length >= 16) {
    return { secret: primary, variable: "PAYMENT_WEBHOOK_SECRET" };
  }
  const fallback = process.env.AT_WEBHOOK_SECRET?.trim();
  if (fallback && fallback.length >= 16) {
    return { secret: fallback, variable: "AT_WEBHOOK_SECRET" };
  }
  return { secret: null, variable: "PAYMENT_WEBHOOK_SECRET" };
}

export function readSignatureHeader(request: Request): string | null {
  return (
    request.headers.get("x-nexus-signature") ||
    request.headers.get("x-signature") ||
    request.headers.get("x-at-signature") ||
    null
  );
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader) return false;
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  if (!/^[0-9a-f]{64}$/i.test(provided)) return false;

  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(provided.toLowerCase(), "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseUgxAmount(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
