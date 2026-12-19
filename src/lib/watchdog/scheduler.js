import { getSettings } from "@/lib/localDb";
import {
  saveWatchdogReport,
  getLatestReportBySignature,
  getMutedSignatures,
  getOpenWatchdogSummary,
} from "@/lib/db/repos/watchdogRepo.js";
import { collectSystemTelemetry } from "./collector.js";
import { detectAnomalies, compareSeverity } from "./detector.js";
import { analyzeWithWatchdogAI } from "./analyzer.js";

const INITIAL_BOOT_DELAY_MS = 25 * 1000;

if (!global._9routerWatchdogState) {
  global._9routerWatchdogState = {
    started: false,
    bootTimer: null,
    intervalTimer: null,
    currentIntervalMs: 0,
    inFlight: false,
    inFlightPromise: null,
    findingLastAlertAt: new Map(),
    lastCheckAt: null,
    lastAiRunAt: null,
    lastPeriodicAt: 0,
    lastError: null,
    lastLiveDetection: null,
  };
}

const state = global._9routerWatchdogState;
if (state.inFlightPromise === undefined) state.inFlightPromise = null;
if (!(state.findingLastAlertAt instanceof Map)) state.findingLastAlertAt = new Map();

function getSafeIntervalMs(config) {
  const sec = Number(config?.checkIntervalSec || 90);
  const clamped = Math.min(Math.max(30, Number.isFinite(sec) ? sec : 90), 600);
  return clamped * 1000;
}

/**
 * Execute one Watchdog sweep:
 * - Always collects 4-layer local telemetry & deterministic findings (0 tokens).
 * - Decides whether to invoke AI analysis based on Hybrid trigger rules (manual / new anomaly / escalation / periodic).
 */
export async function runWatchdogSweep({ trigger = "anomaly", forceAI = false } = {}) {
  if (state.inFlightPromise) {
    if (trigger !== "manual") {
      return { skipped: true, reason: "already-running" };
    }
    await state.inFlightPromise.catch(() => {});
  }

  let runPromise;
  runPromise = (async () => {
    state.inFlight = true;
    state.lastError = null;

    try {
      const settings = await getSettings().catch(() => ({}));
      const config = settings?.watchdogConfig || {};

      if (!forceAI && trigger !== "manual" && config.enabled === false) {
        return { skipped: true, reason: "disabled" };
      }

      const snapshot = await collectSystemTelemetry(config);
      const detection = detectAnomalies(snapshot);
      const now = Date.now();

      state.lastCheckAt = new Date(now).toISOString();
      state.lastLiveDetection = {
        checkedAt: state.lastCheckAt,
        severity: detection.severity,
        signature: detection.signature,
        findingCount: detection.findings.length,
        metrics: detection.metrics,
        findings: detection.findings,
      };

      let shouldRunAI = Boolean(forceAI || trigger === "manual");
      let effectiveTrigger = trigger;

      if (!shouldRunAI) {
        // Check periodic summary schedule first
        const periodicMin = Number(config.periodicSummaryMin || 0);
        const periodicDue =
          periodicMin > 0 && now - Number(state.lastPeriodicAt || 0) >= periodicMin * 60 * 1000;

        if (detection.severity !== "ok") {
          const mutedSet = await getMutedSignatures().catch(() => new Set());
          const findings = Array.isArray(detection.findings) ? detection.findings : [];
          const unmutedFindings = findings.filter(
            (f) => !mutedSet.has(`${f.code}:${f.scope}`)
          );
          const allMuted =
            mutedSet.has(detection.signature) ||
            (findings.length > 0 && unmutedFindings.length === 0);

          if (!allMuted) {
            const prev = await getLatestReportBySignature(detection.signature).catch(() => null);
            const cooldownMs = Math.max(1, Number(config.cooldownMin || 15)) * 60 * 1000;
            const prevMs = prev?.createdAt ? Date.parse(prev.createdAt) : 0;
            const withinSigCooldown = prevMs > 0 && now - prevMs < cooldownMs;
            const hasFreshFinding =
              unmutedFindings.length === 0 ||
              unmutedFindings.some((f) => {
                const lastTs = state.findingLastAlertAt.get(`${f.code}:${f.scope}`) || 0;
                return now - lastTs >= cooldownMs;
              });
            const escalated = prev ? compareSeverity(detection.severity, prev.severity) > 0 : true;

            if ((!prev && hasFreshFinding) || (!withinSigCooldown && hasFreshFinding) || escalated) {
              shouldRunAI = true;
              effectiveTrigger = "anomaly";
            }
          }
        } else if (periodicDue) {
          shouldRunAI = true;
          effectiveTrigger = "periodic";
        }
      }

      if (!shouldRunAI) {
        return {
          skipped: false,
          aiInvoked: false,
          live: state.lastLiveDetection,
        };
      }

      const reportDraft = await analyzeWithWatchdogAI(snapshot, detection, config, {
        trigger: effectiveTrigger,
      });
      const saved = await saveWatchdogReport(reportDraft);
      state.lastAiRunAt = saved.createdAt;
      for (const f of detection.findings || []) {
        state.findingLastAlertAt.set(`${f.code}:${f.scope}`, now);
      }
      if (state.findingLastAlertAt.size > 256) {
        for (const [k, ts] of state.findingLastAlertAt.entries()) {
          if (now - ts > 24 * 60 * 60 * 1000) state.findingLastAlertAt.delete(k);
        }
      }
      if (effectiveTrigger === "periodic") {
        state.lastPeriodicAt = now;
      }

      return {
        skipped: false,
        aiInvoked: true,
        report: saved,
        live: state.lastLiveDetection,
      };
    } catch (error) {
      state.lastError = error?.message || String(error);
      console.warn(`[Watchdog] Sweep failed: ${state.lastError}`);
      throw error;
    } finally {
      state.inFlight = false;
      if (state.inFlightPromise === runPromise) {
        state.inFlightPromise = null;
      }
    }
  })();

  state.inFlightPromise = runPromise;
  return runPromise;
}

async function scheduleIntervalLoop() {
  if (state.intervalTimer) {
    clearInterval(state.intervalTimer);
    state.intervalTimer = null;
  }
  const settings = await getSettings().catch(() => ({}));
  const config = settings?.watchdogConfig || {};
  if (config.enabled === false) {
    state.currentIntervalMs = 0;
    return;
  }
  const intervalMs = getSafeIntervalMs(config);
  state.currentIntervalMs = intervalMs;
  state.intervalTimer = setInterval(() => {
    runWatchdogSweep({ trigger: "anomaly" }).catch(() => {});
  }, intervalMs);
  if (typeof state.intervalTimer.unref === "function") {
    state.intervalTimer.unref();
  }
}

export function startWatchdogScheduler() {
  if (state.started) return;
  state.started = true;

  state.bootTimer = setTimeout(() => {
    state.bootTimer = null;
    scheduleIntervalLoop().catch(() => {});
    runWatchdogSweep({ trigger: "anomaly" }).catch(() => {});
  }, INITIAL_BOOT_DELAY_MS);
  if (typeof state.bootTimer.unref === "function") {
    state.bootTimer.unref();
  }
}

export async function refreshWatchdogScheduler() {
  if (state.bootTimer) {
    clearTimeout(state.bootTimer);
    state.bootTimer = null;
  }
  state.started = true;
  await scheduleIntervalLoop();
}

export function stopWatchdogScheduler() {
  if (state.bootTimer) {
    clearTimeout(state.bootTimer);
    state.bootTimer = null;
  }
  if (state.intervalTimer) {
    clearInterval(state.intervalTimer);
    state.intervalTimer = null;
  }
  state.started = false;
  state.currentIntervalMs = 0;
}

export async function getWatchdogRuntimeStatus() {
  const [settings, summary] = await Promise.all([
    getSettings().catch(() => ({})),
    getOpenWatchdogSummary().catch(() => ({
      openCount: 0,
      criticalCount: 0,
      warningCount: 0,
      highestSeverity: "ok",
      latestOpen: null,
      latestReport: null,
    })),
  ]);

  return {
    config: settings?.watchdogConfig || {},
    runtime: {
      started: state.started,
      inFlight: state.inFlight,
      intervalSec: state.currentIntervalMs ? Math.round(state.currentIntervalMs / 1000) : 0,
      lastCheckAt: state.lastCheckAt,
      lastAiRunAt: state.lastAiRunAt,
      lastError: state.lastError,
    },
    live: state.lastLiveDetection,
    summary,
  };
}
