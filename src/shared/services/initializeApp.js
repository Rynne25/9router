import os from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { existsSync, unlinkSync } from "fs";
import { cleanupProviderConnections, pruneUsageHistory, getSettings, updateSettings, getApiKeys } from "@/lib/localDb";
import {
  enableTunnel, enableTailscale,
  isTunnelManuallyDisabled, isTunnelReconnecting, isTailscaleReconnecting,
  getTunnelService, getTailscaleService, setTunnelUnexpectedExitCallback,
  killCloudflared, isCloudflaredRunning, ensureCloudflared,
  isTailscaleRunning, isTailscaleRunningStrict, isDaemonAlive, startFunnel,
  checkInternet,
  RESTART_COOLDOWN_MS, NETWORK_SETTLE_MS,
  WATCHDOG_INTERVAL_MS, NETWORK_CHECK_INTERVAL_MS, VIRTUAL_IFACE_REGEX,
} from "@/lib/tunnel";
import {
  getMitmStatus,
  startMitm,
  loadEncryptedPassword,
  initDbHooks,
  restoreToolDNS,
  removeAllDNSEntriesSync,
  shutdownMitmOnExitSync,
  cleanOrphanedHosts,
  setBypassMode,
  ensureHostsGuardianRunning,
} from "@/mitm/manager";
import { syncFailSafeConfigFile, syncRuntimeConfigFile } from "@/mitm/credentialStore";
import { checkAllDNSStatus } from "@/mitm/dns/dnsConfig";
import { MITM_DIR } from "@/mitm/paths";
import { syncToJson as syncMitmAliasCache } from "@/lib/mitmAliasCache";
import { killAllBridges } from "@/lib/mcp/stdioSseBridge";
import { setProxyUsageListener } from "open-sse/utils/proxyFetch.js";
import { flushProxyUsage, recordProxyUsage } from "@/lib/network/proxyUsageTracker";

try { setProxyUsageListener(recordProxyUsage); } catch { /* ignore */ }

// Inject correct paths and DB hooks into manager.js (CJS) from ESM context
(function bootstrapMitm() {
  if (!process.env.MITM_SERVER_PATH) {
    try {
      const thisFile = fileURLToPath(import.meta.url);
      const appSrc = dirname(dirname(thisFile));
      const candidate = join(appSrc, "mitm", "server.js");
      if (existsSync(candidate)) process.env.MITM_SERVER_PATH = candidate;
    } catch { /* ignore */ }
  }
  try { initDbHooks(getSettings, updateSettings); } catch { /* ignore */ }
})();

process.setMaxListeners(20);

// Defer heavy startup work so the first HTTP request (login → dashboard) isn't
// starved by DB cleanup, cloudflared download, lsof/DNS probes and OAuth pings.
const STARTUP_DEFER_MS = 200;

// Survive Next.js hot reload
const g = global.__appSingleton ??= {
  signalHandlersRegistered: false,
  watchdogInterval: null,
  networkMonitorInterval: null,
  lastNetworkFingerprint: null,
  lastWatchdogTick: Date.now(),
  lastOnline: null,
  mitmStartInProgress: false,
  tunnelAutoResumed: false,
  tailscaleAutoResumed: false,
  accountSyncInterval: null,
  keepMitmAliveOnExit: false,
};

export async function initializeApp() {
  try {
    // Register cleanup + exit-respawn callback immediately so signals and
    // unexpected cloudflared exits are handled even during the deferred window.
    if (!g.signalHandlersRegistered) {
      const cleanup = () => {
        const cleanShutdown = process.env.NINEROUTER_CLEAN_SHUTDOWN === "1";
        if (cleanShutdown || !g.keepMitmAliveOnExit) {
          try { shutdownMitmOnExitSync(cleanShutdown); } catch {
            try { removeAllDNSEntriesSync(); } catch { /* best effort */ }
          }
        }
        try { killAllBridges(); } catch { /* best effort */ }
        killCloudflared();
        void flushProxyUsage();
        process.exit();
      };
      process.on("SIGINT", cleanup);
      process.on("SIGTERM", cleanup);
      if (process.platform === "win32") process.on("SIGBREAK", cleanup);
      process.on("exit", () => {
        const cleanShutdown = process.env.NINEROUTER_CLEAN_SHUTDOWN === "1";
        if (cleanShutdown || !g.keepMitmAliveOnExit) {
          try { shutdownMitmOnExitSync(cleanShutdown); } catch { /* ignore */ }
        }
      });
      g.signalHandlersRegistered = true;
    }

    setTunnelUnexpectedExitCallback(() => {
      safeRestartTunnel("unexpected-exit").catch(() => {});
    });

    // Defer the heavy work — nothing here blocks incoming requests.
    setTimeout(() => {
      runHeavyStartup().catch((e) => console.error("[InitApp] deferred startup failed:", e.message));
    }, STARTUP_DEFER_MS);
  } catch (error) {
    console.error("[InitApp] Error:", error);
  }
}

async function runHeavyStartup() {
  await cleanupProviderConnections();
  await pruneUsageHistory({ vacuum: true }).catch((err) => {
    console.warn("[Startup] pruneUsageHistory warning:", err?.message || err);
  });
  const settings = await getSettings();

  // Auto-resume tunnel (once per process)
  if (settings.tunnelEnabled && !g.tunnelAutoResumed) {
    g.tunnelAutoResumed = true;
    console.log("[InitApp] Tunnel was enabled, auto-resuming...");
    safeRestartTunnel("startup").catch((e) => console.log("[InitApp] Tunnel resume failed:", e.message));
  }

  // Auto-resume tailscale (once per process)
  if (settings.tailscaleEnabled && !g.tailscaleAutoResumed) {
    g.tailscaleAutoResumed = true;
    console.log("[InitApp] Tailscale was enabled, auto-resuming...");
    safeRestartTailscale("startup").catch((e) => console.log("[InitApp] Tailscale resume failed:", e.message));
  }

  if (settings.tunnelEnabled) ensureCloudflared().catch(() => {});

  const crashSentinel = join(MITM_DIR, ".mitm.crash-disabled");
  if (existsSync(crashSentinel)) {
    try { unlinkSync(crashSentinel); } catch { /* ignore */ }
    if (settings.mitmEnabled) {
      await updateSettings({ mitmEnabled: false, mitmMode: "off" }).catch(() => {});
      settings.mitmEnabled = false;
      settings.mitmMode = "off";
    }
    console.log("[InitApp] Crash-loop detected on previous run — MITM disabled for safety");
  }

  if (settings.mitmEnabled) {
    g.keepMitmAliveOnExit = true;
    globalThis.__keepMitmAliveOnExit = true;
    // Sync mitmAlias DB → JSON cache + runtime/failsafe configs so standalone MITM server can read them.
    syncMitmAliasCache().catch(() => {});
    try {
      const keys = await getApiKeys();
      const activeKey = keys.find(k => k.isActive !== false);
      const mitmMode = settings.mitmMode === "bypass" ? "bypass" : "intercept";
      const routerBaseUrl = (settings.mitmRouterBaseUrl && String(settings.mitmRouterBaseUrl).trim().replace(/\/+$/, "")) || "http://localhost:20128";
      syncRuntimeConfigFile({
        mode: mitmMode,
        bypass: mitmMode === "bypass",
        routerApiKey: activeKey?.key || "sk_9router",
        routerBaseUrl,
      });
      syncFailSafeConfigFile(settings.mitmAutoFailSafe !== false, Boolean(settings.mitmFallbackOn429));
    } catch { /* best effort */ }
    autoStartMitm(settings);
  } else {
    g.keepMitmAliveOnExit = false;
    globalThis.__keepMitmAliveOnExit = false;
    try {
      const rawDns = checkAllDNSStatus();
      if (Object.values(rawDns).some(Boolean)) {
        console.log("[InitApp] Detected orphaned MITM hosts entries while MITM disabled — cleaning up...");
        const password = await loadEncryptedPassword().catch(() => null);
        await cleanOrphanedHosts(password).catch((e) => console.log("[InitApp] Orphaned hosts cleanup failed:", e.message));
      }
    } catch { /* best effort */ }
  }

  if (settings.headroomEnabled) {
    autoStartHeadroom(settings).catch((e) => console.log("[InitApp] Headroom auto-start failed:", e.message));
  }

  if (settings.aistudio2apiAutoStart) {
    autoStartAIStudio2Api(settings).catch((e) => console.log("[InitApp] AIStudio2API auto-start failed:", e.message));
  }

  configureTunnelMonitoring(settings);

  if (hasQuotaAutoPingEnabled(settings)) {
    import("@/shared/services/quotaAutoPing")
      .then(({ startQuotaAutoPing }) => startQuotaAutoPing())
      .catch((e) => console.log("[AutoPing] scheduler start failed:", e.message));
  }

  // Proactive OAuth token refresh (e.g. grok-cli ~6h TTL). Module is idempotent
  // and also started from custom-server.js when that entry is used.
  import("@/sse/services/backgroundTokenRefresh.js")
    .then(({ startBackgroundTokenRefresh }) => startBackgroundTokenRefresh())
    .catch((e) => console.log("[BackgroundTokenRefresh] scheduler start failed:", e.message));

  // Background Account Sync (Remote Peer Auto-Sync - 1-way autonomous pull)
  import("@/lib/sync/syncService.js")
    .then(({ startAccountSyncWorker }) => startAccountSyncWorker())
    .catch((e) => console.log("[AutoSync] Failed to start account sync worker:", e.message));

  // Autonomous LAN Peer Discovery & Auto-Sync (100% Zero-Touch)
  import("@/lib/sync/peerDiscoveryService.js")
    .then(({ startLanDiscoveryWorker }) => startLanDiscoveryWorker())
    .catch((e) => console.log("[PeerDiscovery] Failed to start LAN discovery worker:", e.message));

  // Universal Zero-Touch Internet & Cloud Buffer Sync (E2EE)
  import("@/lib/sync/universalSyncEngine.js")
    .then(({ startRealtimeCloudListener }) => startRealtimeCloudListener())
    .catch((e) => console.log("[UniversalSync] Start failed:", e.message));
}

// Cheap local check: keeps the scheduler module (and its provider graph) unloaded
// when nothing opted in. An enabled schedule counts on its own.
function hasQuotaAutoPingEnabled(settings) {
  return [settings?.claudeAutoPing, settings?.codexAutoPing].some((config) => (
    Object.values(config?.connections || {}).some(Boolean)
    || Object.values(config?.schedules || {}).some((schedule) => schedule?.enabled === true)
  ));
}

async function autoStartMitm(settings) {
  if (g.mitmStartInProgress) return;
  g.mitmStartInProgress = true;
  try {
    if (!settings.mitmEnabled) return;
    const mitmStatus = await getMitmStatus();
    if (mitmStatus.running && mitmStatus.h2 === true) {
      ensureHostsGuardianRunning();
      if (settings.mitmMode === "bypass" && !mitmStatus.bypass) {
        await setBypassMode(true).catch(() => {});
      }
      return;
    }

    const password = await loadEncryptedPassword();
    if (!password && process.platform !== "win32") {
      console.log("[InitApp] MITM was enabled but no saved password found, skipping auto-start");
      return;
    }

    const keys = await getApiKeys();
    const activeKey = keys.find(k => k.isActive !== false);

    console.log(`[InitApp] MITM was enabled (${mitmStatus.running ? "upgrading to H2" : "auto-starting"})...`);
    await startMitm(activeKey?.key || "sk_9router", password);
    console.log("[InitApp] MITM auto-started");
    try {
      await restoreToolDNS(password);
      console.log("[InitApp] DNS restored from saved state");
    } catch (e) {
      console.log("[InitApp] DNS restore failed:", e.message);
    }
    if (settings.mitmMode === "bypass") {
      await setBypassMode(true).catch(() => {});
    }
  } catch (err) {
    console.log("[InitApp] MITM auto-start failed:", err.message);
  } finally {
    g.mitmStartInProgress = false;
  }
}

async function autoStartHeadroom(settings) {
  try {
    const rawUrl = (settings?.headroomUrl || "http://localhost:8787").trim();
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") return;
    const { startHeadroomProxy } = await import("@/lib/headroom/process.js");
    const res = await startHeadroomProxy({
      url: rawUrl,
      codeAware: settings.headroomCodeAware,
      kompress: settings.headroomKompress,
      mode: settings.headroomMode,
      targetRatio: settings.headroomTargetRatio,
    });
    console.log(`[InitApp] Headroom proxy active (${res.alreadyRunning ? "reused" : `pid=${res.pid}`})`);
  } catch (err) {
    console.log(`[InitApp] Headroom auto-start skipped: ${err.message}`);
  }
}

async function autoStartAIStudio2Api(settings) {
  try {
    const { startAIStudio2Api } = await import("@/lib/aistudio2apiManager.js");
    const res = await startAIStudio2Api({
      origin: settings?.aistudio2apiOrigin || "http://127.0.0.1:2048",
      autoInstall: false,
      enableAutoStart: false,
    });
    console.log(`[InitApp] AIStudio2API active (${res.alreadyRunning ? "reused" : `pid=${res.pid}`})`);
  } catch (err) {
    console.log(`[InitApp] AIStudio2API auto-start skipped: ${err.message}`);
  }
}

// Cooldown only applies to repeating watchdog ticks (anti hammer-loop).
// Network/exit events are one-shot transitions → bypass to recover fast.
const FORCE_RESTART_REASONS = /^(startup|netchange|sleep|sleep\+netchange|online|unexpected-exit)$/;

// ─── Safe restart (4 guards: spawn / cooldown / alive / internet) ────────────

async function safeRestartTunnel(reason) {
  const svc = getTunnelService();
  const settings = await getSettings();
  if (!settings.tunnelEnabled) return;
  if (svc.cancelToken.cancelled) return;
  if (svc.spawnInProgress) return;

  const force = FORCE_RESTART_REASONS.test(reason);

  // Process alive = trust cloudflared (self-reconnects via --retries 99, keeps same URL).
  // Killing a live process on network change drops the tunnel and rotates the quick-tunnel URL.
  if (isCloudflaredRunning()) return;

  if (!force && Date.now() - svc.lastRestartAt < RESTART_COOLDOWN_MS) {
    console.log(`[Tunnel] degraded but cooldown active, skip (${reason})`);
    return;
  }
  if (!await checkInternet()) return;

  console.log(`[Tunnel] safeRestart (${reason}) — tunnel unreachable${force ? " [force]" : ""}`);
  try {
    await enableTunnel();
    svc.lastRestartAt = Date.now();
    console.log("[Tunnel] restart success");
  } catch (err) {
    if (!/cloudflared killed|tunnel cancelled/.test(err.message)) {
      console.log("[Tunnel] restart failed:", err.message);
    }
  }
}

async function safeRestartTailscale(reason) {
  const svc = getTailscaleService();
  const settings = await getSettings();
  if (!settings.tailscaleEnabled) return;
  if (svc.cancelToken.cancelled) return;
  if (svc.spawnInProgress) return;

  // Tailscale daemon is OS-level with built-in reconnect; trust it when running (even on netchange).
  // Startup uses strict probe — cached state is cold after process/dev reload.
  const running = reason === "startup" ? await isTailscaleRunningStrict() : isTailscaleRunning();
  if (running) return;

  // Daemon alive but funnel dropped → recover funnel only; never full-restart (preserves login/daemon).
  if (isDaemonAlive() && svc.activeLocalPort) {
    try {
      await startFunnel(svc.activeLocalPort);
      svc.lastRestartAt = Date.now();
      console.log("[Tailscale] funnel re-established (daemon alive)");
    } catch (err) {
      console.log("[Tailscale] funnel recovery failed:", err.message);
    }
    return;
  }

  const force = FORCE_RESTART_REASONS.test(reason);
  if (!force && Date.now() - svc.lastRestartAt < RESTART_COOLDOWN_MS) {
    console.log(`[Tailscale] degraded but cooldown active, skip (${reason})`);
    return;
  }
  if (!await checkInternet()) return;

  console.log(`[Tailscale] safeRestart (${reason}) — daemon not running${force ? " [force]" : ""}`);
  try {
    await enableTailscale();
    svc.lastRestartAt = Date.now();
    console.log("[Tailscale] restart success");
  } catch (err) {
    console.log("[Tailscale] restart failed:", err.message);
  }
}

// ─── Watchdog: 60s tick check both services ──────────────────────────────────

function startWatchdog() {
  if (g.watchdogInterval) return;
  g.watchdogInterval = setInterval(() => {
    safeRestartTunnel("watchdog").catch(() => {});
    safeRestartTailscale("watchdog").catch(() => {});
  }, WATCHDOG_INTERVAL_MS);
  if (g.watchdogInterval.unref) g.watchdogInterval.unref();
}

function stopWatchdog() {
  if (!g.watchdogInterval) return;
  clearInterval(g.watchdogInterval);
  g.watchdogInterval = null;
}

// ─── Network monitor: detect IPv4 fingerprint change + sleep/wake ────────────

function getNetworkFingerprint() {
  const interfaces = os.networkInterfaces();
  const active = [];
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    if (VIRTUAL_IFACE_REGEX.test(name)) continue;
    for (const addr of addrs) {
      if (!addr.internal && addr.family === "IPv4") {
        active.push(`${name}:${addr.address}`);
      }
    }
  }
  return active.sort().join("|");
}

function startNetworkMonitor() {
  if (g.networkMonitorInterval) return;

  g.lastNetworkFingerprint = getNetworkFingerprint();
  g.lastWatchdogTick = Date.now();
  g.lastOnline = null;

  g.networkMonitorInterval = setInterval(async () => {
    try {
      const now = Date.now();
      const elapsed = now - g.lastWatchdogTick;
      g.lastWatchdogTick = now;

      const currentFingerprint = getNetworkFingerprint();
      const networkChanged = currentFingerprint !== g.lastNetworkFingerprint;
      const wasSleep = elapsed > NETWORK_CHECK_INTERVAL_MS * 6;
      if (networkChanged) g.lastNetworkFingerprint = currentFingerprint;

      // Real reachability check (TCP 1.1.1.1:443) — not just interface presence
      const online = await checkInternet();
      const wasOffline = g.lastOnline === false;
      g.lastOnline = online;

      if (!online) return; // no internet → idle, don't restart

      const onlineEdge = wasOffline; // offline → online transition
      if (!networkChanged && !wasSleep && !onlineEdge) return;

      // Wait for DHCP/DNS to settle before probing
      await new Promise((r) => setTimeout(r, NETWORK_SETTLE_MS));

      const reason = onlineEdge ? "online"
        : wasSleep && networkChanged ? "sleep+netchange"
        : wasSleep ? "sleep" : "netchange";
      safeRestartTunnel(reason).catch(() => {});
      safeRestartTailscale(reason).catch(() => {});
    } catch (err) {
      console.log("[NetworkMonitor] error:", err.message);
    }
  }, NETWORK_CHECK_INTERVAL_MS);

  if (g.networkMonitorInterval.unref) g.networkMonitorInterval.unref();
}


function stopNetworkMonitor() {
  if (!g.networkMonitorInterval) return;
  clearInterval(g.networkMonitorInterval);
  g.networkMonitorInterval = null;
  g.lastNetworkFingerprint = null;
  g.lastOnline = null;
}

export function configureTunnelMonitoring(settings) {
  if (settings?.tunnelEnabled || settings?.tailscaleEnabled) {
    startWatchdog();
    startNetworkMonitor();
    return;
  }
  stopWatchdog();
  stopNetworkMonitor();
}

export default initializeApp;
