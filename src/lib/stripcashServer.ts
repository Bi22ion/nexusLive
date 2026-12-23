import type { StripcashModel } from "@/lib/modelFilters";
import { normalizeStripcashModel } from "@/lib/stripcashUtils";

const DEFAULT_API_BASE = "https://go.whitetrafsa.com/api";
const FILTER_KEYS = [
  "tag",
  "limit",
  "offset",
  "strict",
  "broadcastHD",
  "broadcastMobile",
  "ageRange",
  "ethnicity",
  "bodyType",
  "tags",
  "gender",
  "isVr",
  "isMobile",
  "isLovense",
  "isNew",
  "isHd",
  "sortBy",
] as const;

export interface StripcashFetchResult {
  models: StripcashModel[];
  status: number;
  error?: string;
  diagnostic?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function looksLikeModel(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return "username" in value || "login" in value || "modelUsername" in value;
}

function extractRawModels(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (!isRecord(data)) return null;

  for (const key of ["models", "result", "data", "results", "items", "response", "list"]) {
    const value = data[key];
    if (Array.isArray(value)) return value;
    if (isRecord(value)) {
      const nested = extractRawModels(value);
      if (nested) return nested;
      const values = Object.values(value);
      if (values.length > 0 && values.some(looksLikeModel)) return values;
    }
  }

  return null;
}

export async function fetchStripcashModels(
  options: { params?: Record<string, string>; limit?: number } = {}
): Promise<StripcashFetchResult> {
  const userId = process.env.STRIPCASH_USER_ID;
  if (!userId) {
    return {
      models: [],
      status: 500,
      error: "STRIPCASH_USER_ID is not configured",
      diagnostic: "Missing server configuration",
    };
  }

  try {
    const requested = new URLSearchParams(options.params);
    const params = new URLSearchParams({ userId });
    const domain = process.env.STRIPCASH_DOMAIN;
    if (domain) params.set("domain", domain);

    for (const key of FILTER_KEYS) {
      const value = requested.get(key);
      if (value) params.set(key, value);
    }

    const rawLimit = options.limit ?? Number(requested.get("limit") || 24);
    const limit = Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 24;
    params.set("limit", String(Math.min(100, Math.max(1, limit))));

    const base = (process.env.STRIPCASH_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
    const modelsPath = process.env.STRIPCASH_MODELS_PATH === "models" ? "models" : "models/online";
    const headers: Record<string, string> = { Accept: "application/json" };

    if (process.env.STRIPCASH_API_KEY) {
      headers.Authorization = `Bearer ${process.env.STRIPCASH_API_KEY}`;
      headers["X-Api-Key"] = process.env.STRIPCASH_API_KEY;
    }
    if (domain) {
      headers.Origin = `https://${domain}`;
      headers.Referer = `https://${domain}/`;
    }

    const response = await fetch(`${base}/${modelsPath}?${params.toString()}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        models: [],
        status: 502,
        error: `Stripcash API returned HTTP ${response.status}`,
        diagnostic: `Upstream HTTP ${response.status}`,
      };
    }

    const data: unknown = await response.json();
    const rawModels = extractRawModels(data);
    if (!rawModels) {
      return {
        models: [],
        status: 502,
        error: "Stripcash returned an unrecognized response",
        diagnostic: "Unexpected response shape",
      };
    }

    const models = rawModels
      .map(normalizeStripcashModel)
      .filter((model): model is StripcashModel => model !== null);

    return {
      models,
      status: 200,
      diagnostic: models.length ? undefined : "Empty response: no matching models were returned",
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    return {
      models: [],
      status: 502,
      error: isTimeout ? "Stripcash API request timed out" : "Could not reach the Stripcash API",
      diagnostic: isTimeout ? "Upstream timeout" : "Network or invalid JSON response",
    };
  }
}
