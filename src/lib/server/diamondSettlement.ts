import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getPlatformSettlementConfig } from "@/lib/server/settlementConfig";

export type DiamondChargeSource = "tip" | "replay_unlock" | "vod_unlock" | "booking";

export interface DiamondChargeInput {
  payerId: string;
  creatorId: string;
  sourceType: DiamondChargeSource;
  sourceId: string;
  grossDiamonds: number;
  idempotencyKey: string;
}

export interface DiamondChargeResult {
  ok: boolean;
  alreadyProcessed: boolean;
  ledgerId: string | null;
  grossDiamonds: number;
  creatorDiamonds: number;
  platformDiamonds: number;
  payoutStatus: string;
  payoutBatchId: string | null;
  remainingBalance: number | null;
}

export type SettlementErrorCode =
  | "insufficient_diamonds"
  | "booking_not_found"
  | "booking_not_owned"
  | "booking_creator_mismatch"
  | "booking_not_payable"
  | "booking_not_accepted"
  | "booking_already_paid"
  | "invalid_arguments"
  | "settlement_failed";

export class SettlementUnavailableError extends Error {
  constructor(message = "Settlement service is not available yet.") {
    super(message);
    this.name = "SettlementUnavailableError";
  }
}

export class SettlementError extends Error {
  code: SettlementErrorCode;
  constructor(code: SettlementErrorCode, message?: string) {
    super(message ?? code);
    this.name = "SettlementError";
    this.code = code;
  }
}

export function isMissingSchemaError(
  error: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42883" ||
    code === "42703" ||
    code === "PGRST204"
  ) {
    return true;
  }
  const message = error.message ?? "";
  return /could not find the function|does not exist|schema cache/i.test(message);
}

function mapSettlementError(message: string): SettlementError {
  const normalized = message.toLowerCase();
  const known: SettlementErrorCode[] = [
    "insufficient_diamonds",
    "booking_not_found",
    "booking_not_owned",
    "booking_creator_mismatch",
    "booking_not_payable",
    "booking_not_accepted",
    "booking_already_paid",
  ];
  for (const code of known) {
    if (normalized.includes(code)) return new SettlementError(code);
  }
  if (normalized.includes("invalid_")) {
    return new SettlementError("invalid_arguments", message);
  }
  return new SettlementError("settlement_failed", message);
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export async function getSettlementDestination(admin: SupabaseClient | null): Promise<{
  provider: string;
  phone: string;
}> {
  const config = getPlatformSettlementConfig();
  if (!admin) return { provider: config.provider, phone: config.phone };

  const { data, error } = await admin
    .from("platform_settlement_accounts")
    .select("provider, phone")
    .eq("is_default", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaError(error)) {
      return { provider: config.provider, phone: config.phone };
    }
    throw new Error(error.message || "Could not load settlement destination.");
  }

  return {
    provider: (data?.provider as string | undefined) || config.provider,
    phone: (data?.phone as string | undefined) || config.phone,
  };
}

/**
 * Server-only: charges the payer and records the 70/30 split in the earnings
 * ledger through a single atomic RPC. Throws SettlementUnavailableError when
 * migration 0013 has not been applied, and SettlementError for business
 * failures (no diamonds moved, no booking marked paid).
 */
export async function settleDiamondCharge(
  admin: SupabaseClient,
  input: DiamondChargeInput
): Promise<DiamondChargeResult> {
  const { data, error } = await admin.rpc("settle_diamond_charge", {
    p_payer_id: input.payerId,
    p_creator_id: input.creatorId,
    p_source_type: input.sourceType,
    p_source_id: input.sourceId,
    p_gross_diamonds: input.grossDiamonds,
    p_idempotency_key: input.idempotencyKey,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      throw new SettlementUnavailableError();
    }
    throw mapSettlementError(error.message || "");
  }

  const record = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!record || record.ok === false) {
    throw new SettlementError("settlement_failed");
  }

  return {
    ok: true,
    alreadyProcessed: Boolean(record.already_processed),
    ledgerId: typeof record.ledger_id === "string" ? record.ledger_id : null,
    grossDiamonds: toNumber(record.gross_diamonds, input.grossDiamonds),
    creatorDiamonds: toNumber(record.creator_diamonds),
    platformDiamonds: toNumber(record.platform_diamonds),
    payoutStatus:
      typeof record.payout_status === "string" ? record.payout_status : "pending",
    payoutBatchId:
      typeof record.payout_batch_id === "string" ? record.payout_batch_id : null,
    remainingBalance:
      record.remaining_balance === null || record.remaining_balance === undefined
        ? null
        : toNumber(record.remaining_balance),
  };
}

export interface CreditDiamondTopupResult {
  ok: boolean;
  alreadyProcessed: boolean;
  topupId: string | null;
  status: string | null;
  diamondsCredited: number;
  balance: number | null;
  error?: string;
}

export async function creditDiamondTopup(
  admin: SupabaseClient,
  input: {
    provider: string;
    providerTransactionId: string;
    providerRef: string;
    paidAmountUgx: number;
    diamondsCredited: number;
    payloadHash: string;
  }
): Promise<CreditDiamondTopupResult> {
  const { data, error } = await admin.rpc("credit_diamond_topup", {
    p_provider: input.provider,
    p_provider_transaction_id: input.providerTransactionId,
    p_provider_ref: input.providerRef,
    p_paid_amount_ugx: input.paidAmountUgx,
    p_diamonds_credited: input.diamondsCredited,
    p_payload_hash: input.payloadHash,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      throw new SettlementUnavailableError();
    }
    throw new Error(error.message || "Could not verify this top-up.");
  }

  const record = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!record) throw new Error("Empty top-up verification response.");

  return {
    ok: record.ok === true,
    alreadyProcessed: Boolean(record.already_processed),
    topupId: typeof record.topup_id === "string" ? record.topup_id : null,
    status: typeof record.status === "string" ? record.status : null,
    diamondsCredited: toNumber(record.diamonds_credited),
    balance:
      record.balance === null || record.balance === undefined
        ? null
        : toNumber(record.balance),
    error: typeof record.error === "string" ? record.error : undefined,
  };
}

export async function creditTokenPayment(
  admin: SupabaseClient,
  input: {
    transactionId: string;
    userId: string;
    amountUgx: number;
    tokens: number;
    phoneNumber?: string | null;
  }
): Promise<{ ok: boolean; alreadyProcessed: boolean; tokensCredited: number }> {
  const { data, error } = await admin.rpc("credit_token_payment", {
    p_transaction_id: input.transactionId,
    p_user_id: input.userId,
    p_amount: input.amountUgx,
    p_tokens: input.tokens,
    p_phone_number: input.phoneNumber ?? null,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      throw new SettlementUnavailableError();
    }
    throw new Error(error.message || "Could not verify this token payment.");
  }

  const record = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!record || record.ok === false) {
    throw new Error("Token payment verification failed.");
  }

  return {
    ok: true,
    alreadyProcessed: Boolean(record.already_processed),
    tokensCredited: toNumber(record.tokens_credited),
  };
}

export interface PayoutBatchResult {
  batchId: string | null;
  status: string | null;
  entryCount: number;
  totalGrossDiamonds: number;
  totalCreatorDiamonds: number;
  totalPlatformDiamonds: number;
}

export async function createPayoutBatch(
  admin: SupabaseClient,
  input: { provider?: string; entryIds?: string[] | null } = {}
): Promise<PayoutBatchResult> {
  const config = getPlatformSettlementConfig();
  const { data, error } = await admin.rpc("create_payout_batch", {
    p_provider: input.provider || config.provider,
    p_entry_ids: input.entryIds ?? null,
  });
  if (error) {
    if (isMissingSchemaError(error)) throw new SettlementUnavailableError();
    throw new Error(error.message || "Could not create payout batch.");
  }
  const record = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!record) throw new Error("Empty payout batch response.");
  return {
    batchId: typeof record.batch_id === "string" ? record.batch_id : null,
    status: typeof record.status === "string" ? record.status : null,
    entryCount: toNumber(record.entry_count),
    totalGrossDiamonds: toNumber(record.total_gross_diamonds),
    totalCreatorDiamonds: toNumber(record.total_creator_diamonds),
    totalPlatformDiamonds: toNumber(record.total_platform_diamonds),
  };
}

export async function updatePayoutBatchStatus(
  admin: SupabaseClient,
  input: { batchId: string; status: "processing" | "paid" | "failed" | "cancelled" }
): Promise<{ batchId: string; status: string }> {
  const { data, error } = await admin.rpc("update_payout_batch_status", {
    p_batch_id: input.batchId,
    p_status: input.status,
  });
  if (error) {
    if (isMissingSchemaError(error)) throw new SettlementUnavailableError();
    throw new Error(error.message || "Could not update payout batch.");
  }
  const record = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!record || record.ok === false) {
    throw new Error("Payout batch update failed.");
  }
  return {
    batchId: typeof record.batch_id === "string" ? record.batch_id : input.batchId,
    status: typeof record.status === "string" ? record.status : input.status,
  };
}

export function chargeErrorResponse(code: string): {
  status: number;
  body: { error: string; message: string };
} {
  switch (code) {
    case "insufficient_diamonds":
      return {
        status: 402,
        body: {
          error: "insufficient_diamonds",
          message: "Not enough diamonds for this payment.",
        },
      };
    case "booking_not_found":
    case "booking_not_owned":
    case "booking_creator_mismatch":
      return {
        status: 404,
        body: { error: "booking_not_found", message: "Booking not found." },
      };
    case "booking_not_payable":
      return {
        status: 409,
        body: {
          error: "booking_not_payable",
          message: "This booking can no longer be paid.",
        },
      };
    case "booking_not_accepted":
      return {
        status: 409,
        body: {
          error: "booking_not_accepted",
          message: "The creator must accept this booking before payment.",
        },
      };
    case "booking_already_paid":
      return {
        status: 409,
        body: {
          error: "booking_already_paid",
          message: "This booking has already been paid.",
        },
      };
    case "invalid_arguments":
      return {
        status: 400,
        body: { error: "invalid_request", message: "Invalid payment request." },
      };
    default:
      return {
        status: 502,
        body: {
          error: "settlement_failed",
          message: "Could not process this payment right now.",
        },
      };
  }
}
