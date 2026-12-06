import { NextResponse } from "next/server";
import {
  getWatchdogReportById,
  updateWatchdogReportStatus,
  deleteWatchdogReport,
} from "@/lib/db/repos/watchdogRepo.js";

export const dynamic = "force-dynamic";

export async function GET(_request, context) {
  try {
    const { id } = await context.params;
    const report = await getWatchdogReportById(id);
    if (!report) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    return NextResponse.json({ report });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to fetch report" }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const status = String(body?.status || "").toLowerCase();
    if (!["open", "resolved", "muted"].includes(status)) {
      return NextResponse.json({ error: "Invalid status (expected open, resolved, or muted)" }, { status: 400 });
    }
    const updated = await updateWatchdogReportStatus(id, status);
    if (!updated) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, report: updated });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to update report" }, { status: 500 });
  }
}

export async function DELETE(_request, context) {
  try {
    const { id } = await context.params;
    await deleteWatchdogReport(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error?.message || "Failed to delete report" }, { status: 500 });
  }
}
