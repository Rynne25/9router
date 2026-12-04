import { NextResponse } from "next/server";
import { fetchAIStudio2Api, getAIStudio2ApiConfig } from "@/lib/aistudio2apiClient";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { origin } = await getAIStudio2ApiConfig(request);
    const res = await fetchAIStudio2Api("/api/status", {}, request);
    if (!res.ok) {
      return NextResponse.json(
        { running: false, error: `AIStudio2API HTTP ${res.status}`, origin },
        { status: 200 }
      );
    }
    const data = await res.json();
    return NextResponse.json({ ...data, origin, connected: true });
  } catch (error) {
    return NextResponse.json(
      { running: false, error: error.message, connected: false },
      { status: 200 }
    );
  }
}
