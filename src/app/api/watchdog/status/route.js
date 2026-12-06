import { NextResponse } from "next/server";
import { getWatchdogRuntimeStatus, startWatchdogScheduler } from "@/lib/watchdog/scheduler.js";
import { collectSystemTelemetry } from "@/lib/watchdog/collector.js";
import { detectAnomalies } from "@/lib/watchdog/detector.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    startWatchdogScheduler();
    const status = await getWatchdogRuntimeStatus();
    const refreshLive = new URL(request.url).searchParams.get("live") === "1";

    if (refreshLive || !status.live) {
      const snapshot = await collectSystemTelemetry(status.config);
      const detection = detectAnomalies(snapshot);
      status.live = {
        checkedAt: snapshot.collectedAt,
        severity: detection.severity,
        signature: detection.signature,
        findingCount: detection.findings.length,
        metrics: detection.metrics,
        findings: detection.findings,
      };
    }

    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load watchdog status" }, { status: 500 });
  }
}
