import { NextRequest, NextResponse } from "next/server";
import { fetchStripcashModels } from "@/lib/stripcashServer";

const responseHeaders = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const params: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    params[key] = value;
  });

  const result = await fetchStripcashModels({ params });

  if (result.error) {
    return NextResponse.json(
      {
        models: [],
        error: result.error,
        diagnostic: result.diagnostic ?? null,
      },
      { status: result.status, headers: responseHeaders }
    );
  }

  return NextResponse.json(
    { models: result.models, diagnostic: result.diagnostic ?? null },
    { headers: responseHeaders }
  );
}
