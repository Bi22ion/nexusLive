import { NextRequest, NextResponse } from "next/server";
import { getFeedPage } from "@/lib/stripcashFeed";
import { resolveModelCategory } from "@/lib/modelCategories";

export const dynamic = "force-dynamic";

function categoryFromParams(searchParams: URLSearchParams): string | undefined {
  const explicit = searchParams.get("category");
  if (explicit) return explicit;

  if (searchParams.get("isVr") === "true") return "vr";
  if (searchParams.get("isNew") === "true") return "new";
  const tag = `${searchParams.get("tag") ?? ""} ${searchParams.get("tags") ?? ""}`.toLowerCase();
  if (tag.includes("bdsm")) return "bdsm";
  if (tag.includes("ticket")) return "all";
  if (tag.includes("men/")) return "guys";
  if (tag.includes("trans/")) return "trans";
  if (tag.includes("couples/")) return "couples";
  const gender = searchParams.get("gender");
  return gender ? resolveModelCategory(gender) : "all";
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limitParam = Number(searchParams.get("limit") ?? "24");
  const offsetParam = Number(searchParams.get("offset") ?? "0");
  const limit = Number.isFinite(limitParam) ? Math.min(48, Math.max(1, Math.trunc(limitParam))) : 24;
  const offset = Number.isFinite(offsetParam) ? Math.max(0, Math.trunc(offsetParam)) : 0;

  const result = await getFeedPage({
    category: categoryFromParams(searchParams),
    limit,
    offset,
    shelves: searchParams.get("shelves") === "1" || searchParams.get("shelves") === "true",
    filter: searchParams.get("filter") ?? undefined,
    value: searchParams.get("value") ?? undefined,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        models: [],
        counts: result.counts,
        total: 0,
        hasMore: false,
        error: result.error ?? "Could not load the live models feed.",
        diagnostic: result.diagnostic ?? null,
      },
      { status: result.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      models: result.models,
      shelves: result.shelves ?? null,
      counts: result.counts,
      total: result.total,
      hasMore: result.hasMore,
      warming: result.warming ?? false,
      page: { limit, offset },
      diagnostic: result.diagnostic ?? null,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=20, stale-while-revalidate=60",
      },
    }
  );
}
