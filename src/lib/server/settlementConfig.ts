import "server-only";
import { normalizePhoneInput } from "@/lib/creatorEconomyTypes";

// This module is imported only by server route handlers / server libraries.
// Never import it from a client component and never mirror the value into a
// NEXT_PUBLIC_* variable: the platform settlement destination must not ship in
// client bundles.
const DEFAULT_SETTLEMENT_PHONE = "+256708109280";
const DEFAULT_SETTLEMENT_PROVIDER = "mtn_momo";

export interface PlatformSettlementConfig {
  provider: string;
  phone: string;
  source: "env" | "default";
}

export function getPlatformSettlementConfig(): PlatformSettlementConfig {
  const rawPhone = process.env.PLATFORM_SETTLEMENT_PHONE?.trim();
  const envPhone = rawPhone ? normalizePhoneInput(rawPhone) : null;
  const rawProvider = process.env.PLATFORM_SETTLEMENT_PROVIDER?.trim();
  const provider = rawProvider && rawProvider.length <= 40 ? rawProvider : DEFAULT_SETTLEMENT_PROVIDER;

  if (envPhone) {
    return { provider, phone: envPhone, source: "env" };
  }

  return {
    provider: DEFAULT_SETTLEMENT_PROVIDER,
    phone: DEFAULT_SETTLEMENT_PHONE,
    source: "default",
  };
}

export function getPlatformSettlementProvider(): string {
  return getPlatformSettlementConfig().provider;
}
