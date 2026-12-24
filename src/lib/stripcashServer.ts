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
  "broadcastGender",
  "isVr",
  "isMobile",
  "isLovense",
  "isNew",
  "isHd",
  "sortBy",
  "sortOrder",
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

function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

// Production must never point at a developer loopback bridge.
function resolveApiBase(): string {
  const configured = (process.env.STRIPCASH_API_BASE || "").trim().replace(/\/+$/, "");
  if (!configured) return DEFAULT_API_BASE;
  try {
    const parsed = new URL(configured);
    if (process.env.NODE_ENV === "production" && isLoopbackHost(parsed.hostname)) {
      return DEFAULT_API_BASE;
    }
    return configured;
  } catch {
    return DEFAULT_API_BASE;
  }
}

// The legacy feed shape only carried username/status. If a bridge returns that
// degraded payload, transparently retry the canonical API before giving up.
function isDegraded(models: StripcashModel[]): boolean {
  if (models.length === 0) return false;
  return models.every(
    (model) =>
      !model.gender &&
      !model.broadcastGender &&
      !model.previewUrl &&
      !model.avatar &&
      !(Array.isArray(model.previewUrls) && model.previewUrls.length > 0)
  );
}

async function requestModels(
  base: string,
  params: URLSearchParams,
  headers: Record<string, string>,
  modelsPath: string
): Promise<{ result?: StripcashFetchResult; raw?: unknown[] }> {
  try {
    const response = await fetch(`${base}/${modelsPath}?${params.toString()}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });

    if (!response.ok) {
      return {
        result: {
          models: [],
          status: 502,
          error: `Stripcash API returned HTTP ${response.status}`,
          diagnostic: `Upstream HTTP ${response.status}`,
        },
      };
    }

    const data: unknown = await response.json();
    const rawModels = extractRawModels(data);
    if (!rawModels) {
      return {
        result: {
          models: [],
          status: 502,
          error: "Stripcash returned an unrecognized response",
          diagnostic: "Unexpected response shape",
        },
      };
    }

    const models = rawModels
      .map(normalizeStripcashModel)
      .filter((model): model is StripcashModel => model !== null);

    return {
      raw: rawModels,
      result: {
        models,
        status: 200,
        diagnostic: models.length ? undefined : "Empty response: no matching models were returned",
      },
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "TimeoutError";
    return {
      result: {
        models: [],
        status: 502,
        error: isTimeout ? "Stripcash API request timed out" : "Could not reach the Stripcash API",
        diagnostic: isTimeout ? "Upstream timeout" : "Network or invalid JSON response",
      },
    };
  }
}

export async function fetchStripcashModels(
  options: { params?: Record<string, string>; limit?: number; path?: "models" | "models/online" } = {}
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
  params.set("limit", String(Math.min(400, Math.max(1, limit))));

  const modelsPath =
    options.path ??
    (process.env.STRIPCASH_MODELS_PATH === "models/online" ? "models/online" : "models");
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.STRIPCASH_API_KEY) {
    headers.Authorization = `Bearer ${process.env.STRIPCASH_API_KEY}`;
    headers["X-Api-Key"] = process.env.STRIPCASH_API_KEY;
  }
  if (domain) {
    headers.Origin = `https://${domain}`;
    headers.Referer = `https://${domain}/`;
  }

  const base = resolveApiBase();
  const primary = await requestModels(base, params, headers, modelsPath);
  const primaryResult = primary.result ?? { models: [], status: 502 };

  const shouldRetryDefault =
    base !== DEFAULT_API_BASE &&
    (Boolean(primaryResult.error) || isDegraded(primaryResult.models));

  if (shouldRetryDefault) {
    const fallback = await requestModels(DEFAULT_API_BASE, params, headers, modelsPath);
    if (fallback.result && !fallback.result.error) {
      if (!isDegraded(fallback.result.models) || primaryResult.error) {
        return fallback.result;
      }
    }
  }

  return primaryResult;
}
