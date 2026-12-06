import { NextResponse } from "next/server";
import { getSettings } from "@/lib/localDb";
import {
  getWatchdogReportById,
  appendWatchdogChatMessage,
} from "@/lib/db/repos/watchdogRepo.js";
import { askWatchdogQuestion } from "@/lib/watchdog/analyzer.js";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request, context) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const question = String(body?.question || "").trim();
    if (!question) {
      return NextResponse.json({ error: "Vui lòng nhập câu hỏi" }, { status: 400 });
    }

    const report = await getWatchdogReportById(id);
    if (!report) {
      return NextResponse.json({ error: "Không tìm thấy báo cáo" }, { status: 404 });
    }

    const settings = await getSettings();
    const config = settings?.watchdogConfig || {};
    const result = await askWatchdogQuestion(report, question, config);
    const updated = await appendWatchdogChatMessage(id, question, result.answer);

    return NextResponse.json({
      ok: true,
      answer: result.answer,
      engine: result.engine,
      modelUsed: result.modelUsed,
      chatHistory: updated?.chatHistory || [],
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Không thể hỏi AI Watchdog" },
      { status: 500 }
    );
  }
}
