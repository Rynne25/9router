import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const res = await fetchAIStudio2Api(
      "/api/accounts/import/chrome/tiers",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_ids: body.account_ids || [],
          proxy: body.proxy || "",
        }),
      },
      request
    );

    const text = await res.text().catch(() => "");
    // Try parsing NDJSON
    const lines = text.split("\n").filter(Boolean);
    const tiers = [];
    for (const line of lines) {
      try {
        tiers.push(JSON.parse(line));
      } catch {
        // ignore malformed line
      }
    }

    return NextResponse.json({ tiers });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
