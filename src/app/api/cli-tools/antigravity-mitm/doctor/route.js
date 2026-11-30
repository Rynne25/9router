import { NextResponse } from "next/server";
import { getCachedPassword, loadEncryptedPassword, setCachedPassword } from "@/mitm/manager";
import { syncMitmRuntimeAuth } from "@/lib/mitmBridgeSync";

export const dynamic = "force-dynamic";

// GET /api/cli-tools/antigravity-mitm/doctor - Run 6-point MITM bridge diagnostic
export async function GET() {
  try {
    const { diagnoseMitmBridge } = await import("@/mitm/doctor");
    const report = await diagnoseMitmBridge();
    return NextResponse.json(report);
  } catch (error) {
    console.log("Error diagnosing MITM bridge:", error.message);
    return NextResponse.json(
      { error: error.message || "Failed to diagnose MITM bridge" },
      { status: 500 }
    );
  }
}

// POST /api/cli-tools/antigravity-mitm/doctor - Auto-repair MITM bridge & resync auth/configs
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { sudoPassword, autoStart } = body || {};
    const pwd = sudoPassword || getCachedPassword() || (await loadEncryptedPassword()) || "";

    const { repairMitmBridge } = await import("@/mitm/doctor");
    const report = await repairMitmBridge({
      sudoPassword: pwd || undefined,
      autoStart: Boolean(autoStart),
    });

    if (process.platform !== "win32" && sudoPassword) {
      setCachedPassword(sudoPassword);
    }

    await syncMitmRuntimeAuth().catch(() => {});

    return NextResponse.json({ success: true, report });
  } catch (error) {
    console.log("Error repairing MITM bridge:", error.message);
    return NextResponse.json(
      { error: error.message || "Failed to repair MITM bridge" },
      { status: 500 }
    );
  }
}
