import { NextResponse } from "next/server";
import { getWatchdogReports, clearWatchdogReports } from "@/lib/db/repos/watchdogRepo.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Number(searchParams.get("limit") || 40);
    const status = searchParams.get("status") || "all";
    const reports = await getWatchdogReports({ limit, status });
    return NextResponse.json({ reports });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to fetch watchdog reports" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await clearWatchdogReports();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to clear watchdog reports" }, { status: 500 });
  }
}
