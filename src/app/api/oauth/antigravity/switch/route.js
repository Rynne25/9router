import { NextResponse } from "next/server";
import { getProviderConnectionById } from "../../../../../models/index.js";
import { switchAccount } from "../../../../../lib/antigravity/accountService.js";

/**
 * POST /api/oauth/antigravity/switch
 * Calls switchAccount(connectionId, target).
 *
 * Body: { connectionId: string, target?: "ide" | "agy" | "classic" | "all" }
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const connectionId = body?.connectionId || body?.id;
    const target = (body?.target || "ide").toLowerCase();

    if (!connectionId) {
      return NextResponse.json(
        { error: "connectionId is required to switch Antigravity account" },
        { status: 400 }
      );
    }

    const connection = await getProviderConnectionById(connectionId);
    if (!connection) {
      return NextResponse.json(
        { error: `Connection ${connectionId} not found` },
        { status: 404 }
      );
    }

    if (connection.provider !== "antigravity") {
      return NextResponse.json(
        { error: `Connection ${connectionId} is not an Antigravity connection (${connection.provider})` },
        { status: 400 }
      );
    }

    const validTargets = ["ide", "agy", "classic", "all"];
    if (!validTargets.includes(target)) {
      return NextResponse.json(
        { error: `Invalid switch target "${target}". Expected one of: ${validTargets.join(", ")}` },
        { status: 400 }
      );
    }

    const switchResult = await switchAccount(connection, target);

    return NextResponse.json({
      success: true,
      target,
      connectionId: connection.id,
      email: connection.email || connection.name,
      path: switchResult.path,
      message: `Successfully switched ${target} to account ${connection.email || connection.name}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to switch Antigravity account" },
      { status: 500 }
    );
  }
}
