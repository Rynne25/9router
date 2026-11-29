import { NextResponse } from "next/server";
import { getTokenSaverStats } from "@/lib/tokenSaver/events.js";
import { getUsageStats } from "@/lib/usageDb";

const VALID_PERIODS = new Set(["today", "24h", "7d", "30d", "60d", "all"]);

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawPeriod = searchParams.get("period") || "7d";
    const period = VALID_PERIODS.has(rawPeriod) ? rawPeriod : "7d";

    const rawLimit = Number(searchParams.get("limit"));
    const recentLimit = Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(200, Math.max(1, Math.floor(rawLimit)))
      : 40;

    const stats = getTokenSaverStats({ period, recentLimit });

    let totalPromptTokens = 0;
    let totalCachedTokens = 0;
    try {
      const usage = await getUsageStats(period);
      totalPromptTokens = Math.max(0, Number(usage?.totalPromptTokens) || 0);
      totalCachedTokens = Math.max(0, Number(usage?.totalCachedTokens) || 0);
    } catch { /* fail-open when SQLite usage stats unavailable */ }

    const cacheHitPct = totalPromptTokens > 0
      ? Math.min(100, +((totalCachedTokens / totalPromptTokens) * 100).toFixed(1))
      : 0;
    const cacheUsdSavedEst = +(((totalCachedTokens / 1_000_000) * 3 * 0.8).toFixed(2));
    const cacheStats = {
      totalPromptTokens,
      totalCachedTokens,
      cacheHitPct,
      cacheUsdSavedEst,
    };
    const combinedTokensSaved = (stats?.totals?.tokensSaved || 0) + totalCachedTokens;

    return NextResponse.json({
      ...stats,
      cacheStats,
      combinedTokensSaved,
    });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load token saver stats" }, { status: 500 });
  }
}
