import { NextResponse } from "next/server";
import os from "os";
import { getSettings } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getOrCreateSyncToken } from "@/lib/sync/syncService";
import { getProviderConnections } from "@/lib/db/repos/connectionsRepo";
import { isPrivateOrLocalIp } from "@/lib/sync/peerDiscoveryService";

/**
 * GET /api/sync/discovery
 * Announce this 9Router instance to peers on the local private network (LAN/Tailscale).
 * Strictly forbids access from public WAN IPs to prevent unauthorized exfiltration.
 */
export async function GET(request) {
  try {
    // Check client IP
    const clientIp =
      request.headers.get("x-9r-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "127.0.0.1";

    if (!isPrivateOrLocalIp(clientIp)) {
      return NextResponse.json({ error: "Discovery is restricted to local network" }, { status: 403 });
    }

    const settings = await getSettings();
    if (settings.syncAllowLanDiscovery === false) {
      return NextResponse.json({ error: "LAN discovery disabled on this host" }, { status: 403 });
    }

    const [machineId, syncToken, connections] = await Promise.all([
      getConsistentMachineId("9r-lan-discovery"),
      getOrCreateSyncToken(),
      getProviderConnections(),
    ]);

    return NextResponse.json({
      service: "9router",
      version: "0.5.119",
      hostname: os.hostname(),
      machineId,
      accountsCount: connections.length,
      autoSyncToken: syncToken,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.error("[SyncDiscovery] Error:", err.message);
    return NextResponse.json({ error: "Internal discovery error" }, { status: 500 });
  }
}
