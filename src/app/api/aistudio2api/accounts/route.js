import { NextResponse } from "next/server";
import { fetchAIStudio2Api, getAIStudio2ApiConfig } from "@/lib/aistudio2apiClient";
import { syncAccountsArrayToLocalDb } from "@/lib/aistudio2apiSync";

export const dynamic = "force-dynamic";

/**
 * GET /api/aistudio2api/accounts
 * Proxies to AIStudio2API GET /api/accounts, and synchronizes active accounts
 * into 9Router's provider connections list.
 */
export async function GET(request) {
  try {
    const res = await fetchAIStudio2Api("/api/accounts", {}, request);
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `AIStudio2API error (${res.status}): ${errText}` },
        { status: res.status }
      );
    }

    const data = await res.json();
    const accounts = Array.isArray(data?.accounts) ? data.accounts : [];

    // Sync accounts to 9Router provider connections in background
    getAIStudio2ApiConfig(request)
      .then(({ origin, apiKey }) => syncAccountsArrayToLocalDb(accounts, origin, apiKey))
      .catch((err) => {
        console.error("[AIStudio2API] Background connection sync failed:", err.message);
      });

    return NextResponse.json({ accounts });
  } catch (error) {
    return NextResponse.json(
      { error: `Cannot reach AIStudio2API: ${error.message}` },
      { status: 502 }
    );
  }
}

/**
 * POST /api/aistudio2api/accounts
 * Starts browser login in AIStudio2API (POST /api/accounts).
 */
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const res = await fetchAIStudio2Api(
      "/api/accounts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proxy: body.proxy || "",
          locale: body.locale || "vi-VN",
          timezone: body.timezone || "Asia/Ho_Chi_Minh",
          view: body.view || "",
        }),
      },
      request
    );

    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to initiate browser login: ${error.message}` },
      { status: 502 }
    );
  }
}
