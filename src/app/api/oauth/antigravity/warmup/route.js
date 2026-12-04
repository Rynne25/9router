import { NextResponse } from "next/server";
import { getProviderConnections, getProviderConnectionById, updateProviderConnection } from "../../../../../models/index.js";
import { warmupAccount } from "../../../../../lib/antigravity/accountService.js";
import { resolveConnectionProxyConfig } from "../../../../../lib/network/connectionProxy.js";

function buildWarmupDbUpdate(connection, res) {
  const tokenPatch = res.newTokens
    ? {
        accessToken: res.newTokens.accessToken,
        refreshToken: res.newTokens.refreshToken,
        expiresAt: res.newTokens.expiresAt,
        expiresIn: res.newTokens.expiresIn,
      }
    : {};

  if (res.ok) {
    return {
      ...tokenPatch,
      testStatus: "active",
      lastError: null,
      lastErrorAt: null,
      errorCode: null,
      providerSpecificData: {
        ...(connection.providerSpecificData || {}),
        validationBlocked: false,
        isValidationBlocked: false,
        validationReason: null,
        validationUrl: null,
        appealUrl: null,
        lastWarmupAt: new Date().toISOString(),
      },
    };
  }

  const isVerif = Boolean(
    res.verification?.isVerificationRequired ||
      Number(res.status) === 403 ||
      (typeof res.error === "string" &&
        (res.error.includes("(403)") ||
          res.error.includes("[403]") ||
          /verify\s+your\s+account/i.test(res.error) ||
          /TOS_VIOLATION/i.test(res.error)))
  );

  return {
    ...tokenPatch,
    testStatus: "error",
    lastError: res.error || "Warmup failed",
    lastErrorAt: new Date().toISOString(),
    errorCode: isVerif ? 403 : res.status || null,
    providerSpecificData: {
      ...(connection.providerSpecificData || {}),
      validationBlocked: isVerif,
      isValidationBlocked: isVerif,
      validationReason: isVerif
        ? res.verification?.displayReason ||
          res.verification?.message ||
          "Tài khoản bị Google khóa hoặc cần xác minh (HTTP 403)."
        : null,
      validationUrl: isVerif ? res.verification?.validationUrl || null : null,
      appealUrl: isVerif ? res.verification?.appealUrl || null : null,
      lastVerificationDetectedAt: isVerif
        ? new Date().toISOString()
        : connection.providerSpecificData?.lastVerificationDetectedAt,
    },
  };
}

/**
 * POST /api/oauth/antigravity/warmup
 * Triggers warmup for a single connection or all connections (including disabled ones so lock status stays visible).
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

      const proxyConfig = await resolveConnectionProxyConfig(connection.providerSpecificData || {}).catch(() => null);
      const result = await warmupAccount(connection, { proxyConfig });
      await updateProviderConnection(connection.id, buildWarmupDbUpdate(connection, result)).catch(() => {});

      return NextResponse.json({
        success: result.ok,
        connectionId: connection.id,
        email: connection.email,
        isActive: connection.isActive !== false,
        result,
      });
    }

    // Warmup all Antigravity connections (including disabled accounts so 403 lock state is refreshed)
    const connections = await getProviderConnections({ provider: "antigravity" });
    if (connections.length === 0) {
      return NextResponse.json({
        success: true,
        message: "Chưa có tài khoản Antigravity nào để làm nóng",
        results: [],
      });
    }

    const BATCH_SIZE = 5;
    const results = [];
    for (let i = 0; i < connections.length; i += BATCH_SIZE) {
      const batch = connections.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(async (conn) => {
          try {
            const proxyConfig = await resolveConnectionProxyConfig(conn.providerSpecificData || {}).catch(() => null);
            const res = await warmupAccount(conn, { proxyConfig });
            await updateProviderConnection(conn.id, buildWarmupDbUpdate(conn, res)).catch(() => {});
            const isLocked403 = Boolean(!res.ok && (res.verification?.isVerificationRequired || Number(res.status) === 403));
            return {
              connectionId: conn.id,
              email: conn.email,
              isActive: conn.isActive !== false,
              ok: res.ok,
              locked403: isLocked403,
              status: res.status || null,
              model: res.model,
              activated: res.activated,
              text: res.text,
              error: res.error || null,
              verification: res.verification || null,
            };
          } catch (err) {
            return {
              connectionId: conn.id,
              email: conn.email,
              isActive: conn.isActive !== false,
              ok: false,
              locked403: false,
              activated: false,
              error: err.message,
            };
          }
        })
      );
      results.push(...batchResults);
    }

    const activatedCount = results.filter((r) => r.ok && r.activated).length;
    const locked403Count = results.filter((r) => r.locked403).length;

    return NextResponse.json({
      success: true,
      message: `Làm nóng hoàn tất: ${activatedCount}/${connections.length} tài khoản thành công${locked403Count > 0 ? ` · ${locked403Count} tài khoản bị khóa 403` : ""}!`,
      total: connections.length,
      activatedCount,
      locked403Count,
      results,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || "Failed to trigger warmup" },
      { status: 500 }
    );
  }
}
