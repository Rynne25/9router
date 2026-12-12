import { NextResponse } from "next/server";
import { getAIStudio2ApiConfig } from "@/lib/aistudio2apiClient";
import { updateSettings } from "@/lib/localDb";
import {
  getAIStudio2ApiManagerStatus,
  installAIStudio2Api,
  installAIStudio2ApiFromLocalFile,
  readAIStudio2ApiLogs,
  restartAIStudio2Api,
  startAIStudio2Api,
  stopAIStudio2Api,
  upgradeAIStudio2Api,
} from "@/lib/aistudio2apiManager";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request) {
  try {
    const { origin } = await getAIStudio2ApiConfig(request);
    const status = await getAIStudio2ApiManagerStatus(origin);
    const includeLogs = new URL(request.url).searchParams.get("logs") === "1";
    return NextResponse.json({
      ...status,
      ...(includeLogs ? { logs: readAIStudio2ApiLogs(120) } : {}),
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "").toLowerCase();
    const { origin } = await getAIStudio2ApiConfig(request);
    const targetOrigin = body?.origin || origin;

    if (action === "toggle-autostart") {
      const enabled = Boolean(body?.autoStart);
      await updateSettings({ aistudio2apiAutoStart: enabled });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ok: true, ...status });
    }

    if (action === "install") {
      if (body?.async) {
        installAIStudio2Api({ version: body?.version || "latest", force: Boolean(body?.force) }).catch(() => {});
        const status = await getAIStudio2ApiManagerStatus(targetOrigin);
        return NextResponse.json({ ok: true, started: true, ...status });
      }
      const res = await installAIStudio2Api({ version: body?.version || "latest", force: Boolean(body?.force) });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    if (action === "install-manual") {
      const res = await installAIStudio2ApiFromLocalFile(body?.filePath);
      if (body?.autoStart !== false) {
        await startAIStudio2Api({ origin: targetOrigin, autoInstall: false, enableAutoStart: true }).catch(() => {});
      }
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    if (action === "setup" || action === "start") {
      const autoInstall = action === "setup" ? true : body?.autoInstall !== false;
      const enableAutoStart = body?.enableAutoStart !== false;

      if (body?.async) {
        startAIStudio2Api({ origin: targetOrigin, autoInstall, enableAutoStart }).catch(() => {});
        const status = await getAIStudio2ApiManagerStatus(targetOrigin);
        return NextResponse.json({ ok: true, started: true, ...status });
      }

      const res = await startAIStudio2Api({ origin: targetOrigin, autoInstall, enableAutoStart });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    if (action === "stop") {
      const res = await stopAIStudio2Api({
        origin: targetOrigin,
        disableAutoStart: Boolean(body?.disableAutoStart),
      });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    if (action === "restart") {
      const res = await restartAIStudio2Api({ origin: targetOrigin });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    if (action === "upgrade") {
      if (body?.async) {
        upgradeAIStudio2Api({ origin: targetOrigin, version: body?.version || "latest" }).catch(() => {});
        const status = await getAIStudio2ApiManagerStatus(targetOrigin);
        return NextResponse.json({ ok: true, started: true, ...status });
      }
      const res = await upgradeAIStudio2Api({ origin: targetOrigin, version: body?.version || "latest" });
      const status = await getAIStudio2ApiManagerStatus(targetOrigin);
      return NextResponse.json({ ...res, ...status });
    }

    return NextResponse.json(
      { error: `Hành động không hợp lệ: ${action || "(trống)"}` },
      { status: 400 }
    );
  } catch (error) {
    const statusCode = error?.code === "NOT_INSTALLED" ? 409 : 500;
    return NextResponse.json(
      { error: error.message || "Thao tác thất bại", code: error?.code || null },
      { status: statusCode }
    );
  }
}
