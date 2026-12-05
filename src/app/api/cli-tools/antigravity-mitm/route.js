import { execSync } from "child_process";
import { NextResponse } from "next/server";
import {
  getMitmStatus,
  getFastDnsStatus,
  startServer,
  stopServer,
  enableToolDNS,
  disableToolDNS,
  trustCert,
  getCachedPassword,
  setCachedPassword,
  loadEncryptedPassword,
  isSudoPasswordRequired,
  initDbHooks,
} from "@/mitm/manager";
import { getSettings, updateSettings, getApiKeys, createApiKey } from "@/lib/localDb";
import * as credentialStore from "@/mitm/credentialStore";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getOrSetServerCache, invalidateServerCache } from "@/lib/serverCache";

initDbHooks(getSettings, updateSettings);

const MITM_STATUS_CACHE_KEY = "api:mitm:status";

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";

function normalizeMitmRouterBaseUrlInput(input) {
  if (input == null || String(input).trim() === "") {
    return DEFAULT_MITM_ROUTER_BASE;
  }
  const t = String(input).trim().replace(/\/+$/, "");
  let u;
  try {
    u = new URL(t);
  } catch {
    throw new Error("Invalid MITM router URL");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("MITM router URL must use http or https");
  }
  return t;
}

const isWin = process.platform === "win32";

function getPassword(provided) {
  return provided || getCachedPassword() || null;
}

function requiresSudoPassword(pwd) {
  return !isWin && !pwd && isSudoPasswordRequired();
}

let _cachedIsAdmin = null;
function checkIsAdmin() {
  if (_cachedIsAdmin !== null) return _cachedIsAdmin;
  if (isWin) {
    try {
      execSync("net session >nul 2>&1", { windowsHide: true });
      _cachedIsAdmin = true;
    } catch {
      _cachedIsAdmin = false;
    }
    return _cachedIsAdmin;
  }
  _cachedIsAdmin = typeof process.getuid === "function" && process.getuid() === 0;
  return _cachedIsAdmin;
}

function checkPrivilege(pwd) {
  if (checkIsAdmin()) return true;
  if (isWin) return false;
  if (!isSudoPasswordRequired()) return true;
  return !!pwd;
}

// GET - Full MITM status (server + per-tool DNS + mode + events + mapping health)
export async function GET(request) {
  try {
    const force = request ? new URL(request.url).searchParams.get("refresh") === "1" : false;
    const jsonPayload = await getOrSetServerCache(
      MITM_STATUS_CACHE_KEY,
      async () => {
        const [status, settings] = await Promise.all([getMitmStatus(), getSettings()]);
        const hasCachedPassword = !!getCachedPassword() || !!(await loadEncryptedPassword());

        let recentBridgeEvents = [];
        let mappingHealth = { totalMapped: 0, healthyCount: 0, staleTargets: [] };
        try {
          const [dbReader, syncMod] = await Promise.all([
            import("@/mitm/dbReader"),
            import("@/lib/mitmBridgeSync"),
          ]);
          recentBridgeEvents = dbReader.readBridgeEvents?.(25) || [];
          mappingHealth = (await syncMod.inspectMitmMappingsHealth?.()) || mappingHealth;
        } catch {
          /* best effort */
        }

        const running = Boolean(status.running);
        const bypass = Boolean(status.bypass);
        const mode = !running
          ? "off"
          : status.mode === "bypass" || bypass
            ? "bypass"
            : status.mode === "intercept"
              ? "intercept"
              : settings?.mitmMode === "bypass"
                ? "bypass"
                : "intercept";

        return JSON.stringify({
          running,
          pid: status.pid || null,
          mode,
          bypass: mode === "bypass",
          h2: Boolean(status.h2),
          routerHealthy: status.routerHealthy !== false,
          guardianAlive: Boolean(status.guardianAlive),
          orphanedHosts: Boolean(status.orphanedHosts),
          nodeExtraCaConfigured: Boolean(status.nodeExtraCaConfigured),
          certExists: status.certExists || false,
          certTrusted: status.certTrusted || false,
          dnsStatus: status.dnsStatus || {},
          hasCachedPassword,
          isWin,
          needsSudoPassword: !isWin && !hasCachedPassword && isSudoPasswordRequired(),
          isAdmin: checkIsAdmin(),
          mitmRouterBaseUrl:
            (settings.mitmRouterBaseUrl && String(settings.mitmRouterBaseUrl).trim()) ||
            DEFAULT_MITM_ROUTER_BASE,
          autoFailSafe: settings.mitmAutoFailSafe !== false,
          fallbackOn429: settings.mitmFallbackOn429 === true,
          recentBridgeEvents,
          mappingHealth,
        });
      },
      { ttlMs: 4000, staleMs: 12000, force }
    );

    return new NextResponse(jsonPayload, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.log("Error getting MITM status:", error.message);
    return NextResponse.json({ error: "Failed to get MITM status" }, { status: 500 });
  }
}

async function resolveMitmApiKey(providedKey) {
  const trimmed = typeof providedKey === "string" ? providedKey.trim() : "";
  if (trimmed && trimmed !== "sk_9router") {
    return trimmed;
  }

  try {
    const keys = await getApiKeys();
    const active = keys.find((k) => k.isActive !== false);
    if (active?.key) return active.key;

    const settings = await getSettings();
    if (settings.requireApiKey !== false) {
      const machineId = await getConsistentMachineId();
      const created = await createApiKey("Default Key", machineId);
      if (created?.key) return created.key;
    }
  } catch {
    /* fallback below */
  }

  return trimmed || "sk_9router";
}

async function startMitmBridge({ apiKey, sudoPassword, mitmRouterBaseUrl, forceKillPort443 }) {
  const pwd = getPassword(sudoPassword) || (await loadEncryptedPassword()) || "";

  if (requiresSudoPassword(pwd)) {
    return { errorResponse: NextResponse.json({ error: "Missing sudoPassword" }, { status: 400 }) };
  }

  const resolvedApiKey = await resolveMitmApiKey(apiKey);
  if (!resolvedApiKey) {
    return { errorResponse: NextResponse.json({ error: "Missing apiKey" }, { status: 400 }) };
  }

  if (!checkPrivilege(pwd)) {
    return {
      errorResponse: NextResponse.json(
        {
          error: isWin
            ? "Administrator required — restart 9Router as Administrator"
            : "Root or sudo password required to start MITM",
        },
        { status: 403 }
      ),
    };
  }

  if (mitmRouterBaseUrl !== undefined && mitmRouterBaseUrl !== null) {
    try {
      const normalized = normalizeMitmRouterBaseUrlInput(mitmRouterBaseUrl);
      await updateSettings({ mitmRouterBaseUrl: normalized });
    } catch (e) {
      return {
        errorResponse: NextResponse.json(
          { error: e.message || "Invalid MITM router URL" },
          { status: 400 }
        ),
      };
    }
  }

  try {
    const currentSettings = await getSettings();
    credentialStore.syncFailSafeConfigFile?.(
      currentSettings?.mitmAutoFailSafe !== false,
      currentSettings?.mitmFallbackOn429 === true
    );
  } catch { /* best effort */ }

  const result = await startServer(resolvedApiKey, pwd, !!forceKillPort443);
  if (!isWin) setCachedPassword(pwd);

  try {
    const { syncMitmRuntimeAuth } = await import("@/lib/mitmBridgeSync");
    await syncMitmRuntimeAuth();
  } catch { /* best effort */ }

  try {
    credentialStore.syncRuntimeConfigFile?.({
      mode: "intercept",
      bypass: false,
      routerApiKey: resolvedApiKey,
    });
    await credentialStore.saveMitmModeSetting?.("intercept");
  } catch { /* best effort */ }

  return { result };
}

// POST - Start MITM server (cert + server + sync Antigravity DNS)
export async function POST(request) {
  try {
    const body = await request.json();
    const { errorResponse, result } = await startMitmBridge(body || {});
    if (errorResponse) return errorResponse;

    if (body?.syncDns !== false) {
      const pwd = getPassword(body?.sudoPassword) || (await loadEncryptedPassword()) || "";
      try {
        await enableToolDNS("antigravity", pwd);
      } catch (dnsErr) {
        console.warn("[MITM] Auto-enable Antigravity DNS failed:", dnsErr.message);
      }
    }

    invalidateServerCache(MITM_STATUS_CACHE_KEY);
    const updatedStatus = await getMitmStatus().catch(() => ({}));

    return NextResponse.json({
      success: true,
      running: result.running,
      pid: result.pid,
      mode: "intercept",
      dnsStatus: updatedStatus.dnsStatus || {},
    });
  } catch (error) {
    console.log("Error starting MITM server:", error.message);
    if (error.code === "PORT_443_BUSY") {
      return NextResponse.json(
        { error: error.message, code: "PORT_443_BUSY", portOwner: error.portOwner },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message || "Failed to start MITM server" }, { status: 500 });
  } finally {
    invalidateServerCache(MITM_STATUS_CACHE_KEY);
  }
}

// DELETE - Stop MITM server (Full Unload: removes all DNS first, then kills server)
export async function DELETE(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { sudoPassword } = body;
    const pwd = getPassword(sudoPassword) || await loadEncryptedPassword() || "";

    if (requiresSudoPassword(pwd)) {
      return NextResponse.json({ error: "Missing sudoPassword" }, { status: 400 });
    }

    await stopServer(pwd);
    if (!isWin && sudoPassword) setCachedPassword(sudoPassword);
    try {
      await credentialStore.saveMitmModeSetting?.("off");
    } catch { /* best effort */ }

    return NextResponse.json({ success: true, running: false, mode: "off", dnsStatus: {} });
  } catch (error) {
    console.log("Error stopping MITM server:", error.message);
    return NextResponse.json({ error: error.message || "Failed to stop MITM server" }, { status: 500 });
  } finally {
    invalidateServerCache(MITM_STATUS_CACHE_KEY);
  }
}

// PATCH - Toggle DNS, Fail-Safe, 429 fallback, Hot-Bypass mode, orphaned hosts, or clear events
export async function PATCH(request) {
  try {
    const body = await request.json();
    const { tool, action, sudoPassword, enabled, mode } = body || {};

    if (action === "set-failsafe") {
      const nextEnabled = enabled !== false;
      if (body.fallbackOn429 !== undefined) {
        const nextFallback = Boolean(body.fallbackOn429);
        await updateSettings({ mitmAutoFailSafe: nextEnabled, mitmFallbackOn429: nextFallback });
        credentialStore.syncFailSafeConfigFile?.(nextEnabled, nextFallback);
        return NextResponse.json({
          success: true,
          autoFailSafe: nextEnabled,
          fallbackOn429: nextFallback,
        });
      }
      await updateSettings({ mitmAutoFailSafe: nextEnabled });
      credentialStore.syncFailSafeConfigFile?.(nextEnabled);
      return NextResponse.json({ success: true, autoFailSafe: nextEnabled });
    }

    if (action === "set-fallback-429") {
      const nextFallback = Boolean(enabled);
      const currentSettings = await getSettings();
      const autoFailSafe = currentSettings?.mitmAutoFailSafe !== false;
      await updateSettings({ mitmFallbackOn429: nextFallback });
      credentialStore.syncFailSafeConfigFile?.(autoFailSafe, nextFallback);
      return NextResponse.json({ success: true, fallbackOn429: nextFallback });
    }

    if (action === "set-mode") {
      if (mode !== "intercept" && mode !== "bypass") {
        return NextResponse.json({ error: "mode must be intercept or bypass" }, { status: 400 });
      }
      const managerMod = await import("@/mitm/manager");
      if (mode === "bypass") {
        if (typeof managerMod.setBypassMode === "function") {
          await managerMod.setBypassMode(true);
        } else {
          credentialStore.syncRuntimeConfigFile?.({ mode: "bypass", bypass: true });
          await credentialStore.saveMitmModeSetting?.("bypass");
        }
        return NextResponse.json({ success: true, mode: "bypass", bypass: true });
      }

      const status = await getMitmStatus();
      const pwd = getPassword(sudoPassword) || (await loadEncryptedPassword()) || "";
      if (status.running) {
        if (typeof managerMod.setBypassMode === "function") {
          await managerMod.setBypassMode(false);
        } else {
          credentialStore.syncRuntimeConfigFile?.({ mode: "intercept", bypass: false });
          await credentialStore.saveMitmModeSetting?.("intercept");
        }
        if (body?.syncDns !== false) {
          try {
            await enableToolDNS("antigravity", pwd);
          } catch (dnsErr) {
            console.warn("[MITM] Auto-enable Antigravity DNS on intercept mode failed:", dnsErr.message);
          }
        }
        const updatedStatus = await getMitmStatus().catch(() => ({}));
        return NextResponse.json({
          success: true,
          mode: "intercept",
          bypass: false,
          running: true,
          dnsStatus: updatedStatus.dnsStatus || {},
        });
      }

      const { errorResponse, result } = await startMitmBridge(body || {});
      if (errorResponse) return errorResponse;
      if (body?.syncDns !== false) {
        try {
          await enableToolDNS("antigravity", pwd);
        } catch (dnsErr) {
          console.warn("[MITM] Auto-enable Antigravity DNS on start failed:", dnsErr.message);
        }
      }
      const updatedStatus = await getMitmStatus().catch(() => ({}));
      return NextResponse.json({
        success: true,
        mode: "intercept",
        bypass: false,
        running: result.running,
        pid: result.pid,
        dnsStatus: updatedStatus.dnsStatus || {},
      });
    }

    if (action === "clean-orphaned-hosts") {
      const pwd = getPassword(sudoPassword) || (await loadEncryptedPassword()) || "";
      if (requiresSudoPassword(pwd)) {
        return NextResponse.json({ error: "Missing sudoPassword" }, { status: 400 });
      }
      if (!checkPrivilege(pwd)) {
        return NextResponse.json(
          {
            error: isWin
              ? "Administrator required — restart 9Router as Administrator"
              : "Root or sudo password required to clean hosts",
          },
          { status: 403 }
        );
      }
      const managerMod = await import("@/mitm/manager");
      await managerMod.cleanOrphanedHosts?.(pwd);
      if (!isWin && sudoPassword) setCachedPassword(sudoPassword);
      const status = await getMitmStatus();
      return NextResponse.json({ success: true, ...status });
    }

    if (action === "clear-events") {
      const dbReader = await import("@/mitm/dbReader");
      dbReader.clearBridgeEvents?.();
      return NextResponse.json({ success: true });
    }

    const pwd = getPassword(sudoPassword) || await loadEncryptedPassword() || "";

    if (!tool || !action) {
      return NextResponse.json({ error: "tool and action required" }, { status: 400 });
    }
    if (requiresSudoPassword(pwd)) {
      return NextResponse.json({ error: "Missing sudoPassword" }, { status: 400 });
    }
    if (!checkPrivilege(pwd)) {
      return NextResponse.json(
        { error: isWin ? "Administrator required — restart 9Router as Administrator" : "Root or sudo password required to modify DNS" },
        { status: 403 }
      );
    }

    if (action === "enable") {
      await enableToolDNS(tool, pwd);
    } else if (action === "disable") {
      await disableToolDNS(tool, pwd);
    } else if (action === "trust-cert") {
      await trustCert(pwd);
      if (!isWin && sudoPassword) setCachedPassword(sudoPassword);
      const status = await getMitmStatus();
      return NextResponse.json({ success: true, certTrusted: status.certTrusted });
    } else {
      return NextResponse.json({ error: "action must be enable, disable, or trust-cert" }, { status: 400 });
    }

    if (!isWin && sudoPassword) setCachedPassword(sudoPassword);

    const dnsStatus = typeof getFastDnsStatus === "function"
      ? await getFastDnsStatus()
      : (await getMitmStatus()).dnsStatus;
    return NextResponse.json({ success: true, dnsStatus });
  } catch (error) {
    console.log("Error toggling DNS:", error.message);
    if (error.code === "PORT_443_BUSY") {
      return NextResponse.json(
        { error: error.message, code: "PORT_443_BUSY", portOwner: error.portOwner },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message || "Failed to toggle DNS" }, { status: 500 });
  } finally {
    invalidateServerCache(MITM_STATUS_CACHE_KEY);
  }
}
