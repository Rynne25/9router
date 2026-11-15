import { NextResponse } from "next/server";
import { popPendingSyncNotifications, getUniversalSyncStatus, pollCloudBuffer } from "@/lib/sync/universalSyncEngine";

/**
 * GET /api/sync/events
 * Returns any new sync notifications received from remote machines.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get("check") === "true") {
      await pollCloudBuffer();
    }

    const notifications = popPendingSyncNotifications();
    const status = getUniversalSyncStatus();

    return NextResponse.json({
      notifications,
      status,
      timestamp: Date.now(),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
