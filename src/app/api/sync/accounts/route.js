import { NextResponse } from "next/server";
import { getOrCreateSyncToken, verifySyncToken, getExportableAccounts } from "@/lib/sync/syncService";

/**
 * GET /api/sync/accounts
 * Export accounts for an authorized remote peer.
 * Protected by header `x-9r-sync-token`.
 */
export async function GET(request) {
  try {
    const providedToken = request.headers.get("x-9r-sync-token");
    const currentToken = await getOrCreateSyncToken();

    if (!providedToken || !verifySyncToken(providedToken, currentToken)) {
      return NextResponse.json({ error: "Invalid sync token" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const providersParam = searchParams.get("providers");
    const filterProviders = providersParam
      ? providersParam.split(",").map((p) => p.trim()).filter(Boolean)
      : [];

    const accounts = await getExportableAccounts(filterProviders);

    return NextResponse.json({
      version: 1,
      total: accounts.length,
      accounts,
      exportedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[SyncAPI] Error exporting accounts:", err);
    return NextResponse.json({ error: err.message || "Failed to export accounts" }, { status: 500 });
  }
}
