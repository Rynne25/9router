import { NextResponse } from "next/server";
import { getProviderConnections, getProviderConnectionById, updateProviderConnection } from "../../../../../models/index.js";
import { warmupAccount } from "../../../../../lib/antigravity/accountService.js";

/**
 * POST /api/oauth/antigravity/warmup
 * Triggers warmup for a single connection or all connections.
 *
 * Body: { connectionId?: string, all?: boolean }
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const connectionId = body?.connectionId || body?.id || null;
    const isAll = body?.all === true || !connectionId;

    if (connectionId && !isAll) {
      const connection = await getProviderConnectionById(connectionId);
      if (!connection) {
        return NextResponse.json(
          { error: `Connection ${connectionId} not found` },
          { status: 404 }
        );
      }
      if (connection.provider !== "antigravity") {
        return NextResponse.json(
          { error: `Connection is not an Antigravity provider (${connection.provider})` },
          { status: 400 }
        );
      }

      const result = await warmupAccount(connection);
      if (result.ok) {
        await updateProviderConnection(connection.id, {
          providerSpecificData: {
            ...(connection.providerSpecificData || {}),
            lastWarmupAt: new Date().toISOString(),
          },
        }).catch(() => {});
      }
      return NextResponse.json({
        success: result.ok,
        connectionId: connection.id,
        email: connection.email,
        result,
      });
    }

    // Warmup all Antigravity connections
    const connections = await getProviderConnections({ provider: "antigravity" });
    if (connections.length === 0) {
      return NextResponse.json({
        success: true,
        message: "No Antigravity connections configured to warm up",
        results: [],
      });
    }

    const results = [];
    for (const conn of connections) {
      try {
        const res = await warmupAccount(conn);
        if (res.ok) {
          await updateProviderConnection(conn.id, {
            providerSpecificData: {
              ...(conn.providerSpecificData || {}),
              lastWarmupAt: new Date().toISOString(),
            },
          }).catch(() => {});
        }
        results.push({
          connectionId: conn.id,
          email: conn.email,
          ok: res.ok,
          model: res.model,
          activated: res.activated,
          text: res.text,
          error: res.error || null,
          verification: res.verification || null,
        });
      } catch (err) {
        results.push({
          connectionId: conn.id,
          email: conn.email,
          ok: false,
          activated: false,
          error: err.message,
        });
      }
    }

    const activatedCount = results.filter((r) => r.ok && r.activated).length;

    return NextResponse.json({
      success: true,
      total: connections.length,
      activatedCount,
      results,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to trigger warmup" },
      { status: 500 }
    );
  }
}
