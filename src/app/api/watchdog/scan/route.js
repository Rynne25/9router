import { NextResponse } from "next/server";
import { runWatchdogSweep, getWatchdogRuntimeStatus } from "@/lib/watchdog/scheduler.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const trigger = body?.trigger === "periodic" ? "periodic" : "manual";
    const result = await runWatchdogSweep({ trigger, forceAI: true });
    const status = await getWatchdogRuntimeStatus();
    return NextResponse.json({
      ok: true,
      report: result?.report || null,
      live: result?.live || status.live,
      summary: status.summary,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Watchdog scan failed" },
      { status: 500 }
    );
  }
}
