import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const res = await fetchAIStudio2Api("/api/accounts/tasks", {}, request);
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
