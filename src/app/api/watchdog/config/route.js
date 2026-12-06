import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/localDb";
import { refreshWatchdogScheduler } from "@/lib/watchdog/scheduler.js";

export const dynamic = "force-dynamic";

const ALLOWED_THINKING = new Set(["auto", "none", "minimal", "low", "medium", "high", "xhigh", "extra"]);

function sanitizeWatchdogConfig(input, current = {}) {
  const next = {
    enabled: input?.enabled !== undefined ? Boolean(input.enabled) : current.enabled !== false,
    checkIntervalSec: Math.min(
      Math.max(30, Number(input?.checkIntervalSec ?? current.checkIntervalSec ?? 90) || 90),
      600
    ),
    periodicSummaryMin: Math.min(
      Math.max(0, Number(input?.periodicSummaryMin ?? current.periodicSummaryMin ?? 0) || 0),
      1440
    ),
    cooldownMin: Math.min(
      Math.max(1, Number(input?.cooldownMin ?? current.cooldownMin ?? 15) || 15),
      240
    ),
    model: String(input?.model ?? current.model ?? "gemini-3.8-flash").trim().slice(0, 160) || "gemini-3.8-flash",
    thinkingLevel: ALLOWED_THINKING.has(String(input?.thinkingLevel ?? current.thinkingLevel ?? "low").toLowerCase())
      ? String(input?.thinkingLevel ?? current.thinkingLevel ?? "low").toLowerCase()
      : "low",
    fallbackModel: String(input?.fallbackModel ?? current.fallbackModel ?? "").trim().slice(0, 160),
    sources: {
      consoleLogs:
        input?.sources?.consoleLogs !== undefined
          ? Boolean(input.sources.consoleLogs)
          : current?.sources?.consoleLogs !== false,
      requestErrors:
        input?.sources?.requestErrors !== undefined
          ? Boolean(input.sources.requestErrors)
          : current?.sources?.requestErrors !== false,
      providers:
        input?.sources?.providers !== undefined
          ? Boolean(input.sources.providers)
          : current?.sources?.providers !== false,
      sidecars:
        input?.sources?.sidecars !== undefined
          ? Boolean(input.sources.sidecars)
          : current?.sources?.sidecars !== false,
    },
  };
  return next;
}

export async function GET() {
  try {
    const settings = await getSettings();
    return NextResponse.json({ config: settings?.watchdogConfig || {} });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to load watchdog config" }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const settings = await getSettings();
    const sanitized = sanitizeWatchdogConfig(body?.config || body, settings?.watchdogConfig || {});
    const updated = await updateSettings({ watchdogConfig: sanitized });
    await refreshWatchdogScheduler();
    return NextResponse.json({ ok: true, config: updated.watchdogConfig });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to update watchdog config" }, { status: 500 });
  }
}
