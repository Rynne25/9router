import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    let res = await fetchAIStudio2Api("/api/pairing", {}, request);
    if (res.status === 404) {
      res = await fetchAIStudio2Api("/api/pairing", { method: "POST" }, request);
    }
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}

export async function POST(request) {
  try {
    const res = await fetchAIStudio2Api("/api/pairing", { method: "POST" }, request);
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
