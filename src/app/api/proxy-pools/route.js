import { NextResponse } from "next/server";
import { createProxyPool, getProviderConnections, getProxyPools } from "@/models";
import { buildProxyUsageSummary, flushProxyUsage } from "@/lib/network/proxyUsageTracker";

function toBoolean(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function normalizeOptionalBytes(value) {
  if (value === null || value === "") return null;
  if (value === undefined) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined;
}

const VALID_PROXY_TYPES = ["http", "vercel", "cloudflare", "deno", "netlify"];

function normalizeProxyPoolInput(body = {}) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const proxyUrl = typeof body?.proxyUrl === "string" ? body.proxyUrl.trim() : "";
  const noProxy = typeof body?.noProxy === "string" ? body.noProxy.trim() : "";
  const isActive = body?.isActive === undefined ? true : body.isActive === true;
  const strictProxy = body?.strictProxy === true;
  const type = VALID_PROXY_TYPES.includes(body?.type) ? body.type : "http";
  const quotaLimitBytes = normalizeOptionalBytes(body?.quotaLimitBytes);
  const usedBytes = normalizeOptionalBytes(body?.usedBytes);

  if (!name) {
    return { error: "Name is required" };
  }

  if (!proxyUrl) {
    return { error: "Proxy URL is required" };
  }

  return {
    name,
    proxyUrl,
    noProxy,
    isActive,
    strictProxy,
    type,
    ...(quotaLimitBytes !== undefined ? { quotaLimitBytes } : {}),
    ...(usedBytes !== undefined ? { usedBytes } : {}),
  };
}

// GET /api/proxy-pools - List proxy pools
export async function GET(request) {
  try {
    await flushProxyUsage();
    const { searchParams } = new URL(request.url);
    const isActive = toBoolean(searchParams.get("isActive"));
    const includeUsage = searchParams.get("includeUsage") === "true";

    const filter = {};
    if (isActive !== undefined) {
      filter.isActive = isActive;
    }

    const proxyPools = await getProxyPools(filter);
    const connections = includeUsage ? await getProviderConnections() : [];
    const { enrichedPools, sharedQuotaGroups } = buildProxyUsageSummary(proxyPools, connections);

    return NextResponse.json({ proxyPools: enrichedPools, sharedQuotaGroups });
  } catch (error) {
    console.log("Error fetching proxy pools:", error);
    return NextResponse.json({ error: "Failed to fetch proxy pools" }, { status: 500 });
  }
}

// POST /api/proxy-pools - Create proxy pool
export async function POST(request) {
  try {
    const body = await request.json();
    const normalized = normalizeProxyPoolInput(body);

    if (normalized.error) {
      return NextResponse.json({ error: normalized.error }, { status: 400 });
    }

    const proxyPool = await createProxyPool(normalized);
    return NextResponse.json({ proxyPool }, { status: 201 });
  } catch (error) {
    console.log("Error creating proxy pool:", error);
    return NextResponse.json({ error: "Failed to create proxy pool" }, { status: 500 });
  }
}
