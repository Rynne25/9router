import { NextResponse } from "next/server";
import { discoverLanPeers, autoSyncFromDiscoveredPeers, getCachedDiscoveredPeers } from "@/lib/sync/peerDiscoveryService";

/**
 * GET /api/sync/peers
 * Discover other 9Router peers on the local network.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceScan = searchParams.get("scan") === "true";

    const peers = forceScan ? await discoverLanPeers() : getCachedDiscoveredPeers();
    return NextResponse.json({
      peers,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.error("[SyncPeers] Error:", err.message);
    return NextResponse.json({ error: "Failed to scan peers" }, { status: 500 });
  }
}

/**
 * POST /api/sync/peers
 * Trigger immediate autonomous discovery & sync.
 */
export async function POST() {
  try {
    const result = await autoSyncFromDiscoveredPeers();
    return NextResponse.json({
      success: true,
      result,
    });
  } catch (err) {
    console.error("[SyncPeers] Auto-sync failed:", err.message);
    return NextResponse.json({ error: err.message || "Failed to auto-sync" }, { status: 500 });
  }
}
