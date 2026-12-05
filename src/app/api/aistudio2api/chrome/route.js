import { NextResponse } from "next/server";
import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";
import {
  scanLocalChromiumProfiles,
  isChromeProcessRunning,
  resolveInteractiveUserEnv,
} from "@/lib/chromeProfileScanner";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const userEnv = resolveInteractiveUserEnv(process.env);
  const { profiles: localProfiles, detectedBrowsers } = scanLocalChromiumProfiles();
  const chromeRunning = await isChromeProcessRunning();

  try {
    const res = await fetchAIStudio2Api("/api/accounts/import/chrome", { timeoutMs: 8000 }, request);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return NextResponse.json(
        {
          profiles: [],
          localProfiles,
          diagnostics: {
            serviceReachable: true,
            upstreamStatus: res.status,
            upstreamError: data?.error || data?.message || `AIStudio2API trả lỗi HTTP ${res.status}`,
            chromeRunning,
            detectedBrowsers,
            runtimeUser: userEnv.USERNAME || userEnv.USER || null,
          },
        },
        { status: 200 }
      );
    }

    const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
    return NextResponse.json(
      {
        ...data,
        profiles,
        localProfiles,
        diagnostics: {
          serviceReachable: true,
          upstreamStatus: res.status,
          upstreamError: null,
          chromeRunning,
          detectedBrowsers,
          runtimeUser: userEnv.USERNAME || userEnv.USER || null,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        profiles: [],
        localProfiles,
        diagnostics: {
          serviceReachable: false,
          upstreamStatus: 502,
          upstreamError: `Không thể kết nối AIStudio2API (${error.message}). Hãy chắc chắn dịch vụ AIStudio2API đang bật.`,
          chromeRunning,
          detectedBrowsers,
          runtimeUser: userEnv.USERNAME || userEnv.USER || null,
        },
      },
      { status: 200 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const res = await fetchAIStudio2Api(
      "/api/accounts/import/chrome",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      request
    );
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 502 });
  }
}
