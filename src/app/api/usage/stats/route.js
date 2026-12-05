import { NextResponse } from "next/server";
import { getUsageStats } from "@/lib/usageDb";
import { getOrSetServerCache } from "@/lib/serverCache";

const VALID_PERIODS = new Set(["today", "24h", "7d", "30d", "60d", "all"]);

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "7d";
    const force = searchParams.get("refresh") === "1";

    if (!VALID_PERIODS.has(period)) {
      return NextResponse.json({ error: "Invalid period" }, { status: 400 });
    }

    const jsonPayload = await getOrSetServerCache(
      `api:usage:stats:${period}`,
      async () => JSON.stringify(await getUsageStats(period)),
      { ttlMs: 5000, staleMs: 25000, force }
    );

    return new NextResponse(jsonPayload, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[API] Failed to get usage stats:", error);
    return NextResponse.json({ error: "Failed to fetch usage stats" }, { status: 500 });
  }
}
