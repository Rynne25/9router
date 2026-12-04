import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const proxy = searchParams.get("proxy") || "";
    const path = proxy ? `/api/accounts/import/browsers?proxy=${encodeURIComponent(proxy)}` : "/api/accounts/import/browsers";
    const res = await fetchAIStudio2Api(path, {}, request);
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
