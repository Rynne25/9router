import { fetchAIStudio2Api } from "@/lib/aistudio2apiClient";
import { getApiKeys } from "@/lib/localDb";
import { buildRuleBasedReport, compareSeverity } from "./detector.js";
import { redactSecrets } from "./collector.js";

const VALID_ROUTES = new Set([
  "/dashboard",
  "/dashboard/mitm",
  "/dashboard/token-saver",
  "/dashboard/usage",
  "/dashboard/providers",
  "/dashboard/providers/antigravity",
  "/dashboard/providers/aistudio2api",
  "/dashboard/combos",
  "/dashboard/quota",
  "/dashboard/endpoint",
  "/dashboard/cli-tools",
  "/dashboard/proxy-pools",
  "/dashboard/pxpipe",
  "/dashboard/console-log",
  "/dashboard/profile",
]);

const SYSTEM_ANALYST_PROMPT = `Bạn là Principal SRE AI Watchdog tích hợp trực tiếp bên trong hệ thống 9Router (local AI API proxy & router).
Nhiệm vụ của bạn: đọc snapshot telemetry 4 lớp (Console logs, Request/Error telemetry, Provider/Account health, Sidecars MITM/Headroom/PXPIPE/Tunnel/AIStudio2API/RAM) và đối chiếu chéo để phát hiện vấn đề đang tồn đọng, xác định nguyên nhân gốc và đề xuất cách khắc phục cụ thể.

Quy tắc bắt buộc:
1. Trả về DUY NHẤT một JSON hợp lệ (không thêm chữ thừa ngoài JSON).
2. Toàn bộ nội dung văn bản (title, summary, rootCause, suggestedFix) viết bằng Tiếng Việt súc tích, kỹ thuật rõ ràng, không dài dòng.
3. CHỈ dựa vào dữ liệu thực tế có trong snapshot; TUYỆT ĐỐI không bịa thêm lỗi không có trong dữ liệu.
4. Nếu hệ thống không có lỗi đáng kể, đặt severity là "ok", issues là mảng rỗng [].
5. Trường route trong mỗi issue CHỈ chọn từ danh sách route hợp lệ của 9Router:
   /dashboard, /dashboard/mitm, /dashboard/token-saver, /dashboard/usage, /dashboard/providers, /dashboard/providers/antigravity, /dashboard/providers/aistudio2api, /dashboard/combos, /dashboard/quota, /dashboard/endpoint, /dashboard/cli-tools, /dashboard/proxy-pools, /dashboard/pxpipe, /dashboard/console-log, /dashboard/profile.

Schema JSON bắt buộc:
{
  "severity": "ok" | "warning" | "critical",
  "title": "Tiêu đề ngắn gọn <= 90 ký tự",
  "summary": "Tóm tắt tình trạng chung 1-3 câu nêu rõ con số và điểm nghẽn chính",
  "issues": [
    {
      "severity": "warning" | "critical",
      "layer": "console" | "requests" | "providers" | "sidecars",
      "title": "Tên sự cố ngắn gọn",
      "rootCause": "Phân tích nguyên nhân gốc có đối chiếu giữa các lớp",
      "evidence": ["trích dẫn log/con số ngắn gọn tối đa 3 dòng"],
      "suggestedFix": "Bước xử lý cụ thể, an toàn cho người vận hành",
      "route": "/dashboard/..."
    }
  ]
}`;

const SYSTEM_QA_PROMPT = `Bạn là AI System Watchdog của 9Router. Người dùng đang hỏi thêm về một báo cáo sự cố cụ thể đã chụp snapshot telemetry 4 lớp.
Hãy trả lời bằng Tiếng Việt trực diện, chính xác theo dữ liệu snapshot + các sự cố đã ghi nhận.
Nếu người dùng hỏi cách sửa, đưa các bước cụ thể hoặc lệnh/vị trí cần kiểm tra trong 9Router. Không bịa đặt dữ liệu ngoài snapshot.`;

/**
 * Parse a model specification such as:
 * - "gemini-3.8-flash" -> AIStudio2API direct
 * - "aistudio2api/gemini-3.8-flash(low)" -> AIStudio2API direct + thinkingLevel="low"
 * - "as2a/gemini-3.8-flash" -> AIStudio2API direct
 * - "ag/gemini-4-argon(medium)" -> Local 9Router provider
 */
export function parseWatchdogModelSpec(rawModel, fallbackThinkingLevel = "low") {
  let clean = String(rawModel || "gemini-3.8-flash").trim();
  if (!clean) clean = "gemini-3.8-flash";

  let extractedLevel = fallbackThinkingLevel || "";
  const levelMatch = clean.match(/\(([^)]+)\)$/);
  if (levelMatch) {
    extractedLevel = levelMatch[1].trim().toLowerCase();
    clean = clean.slice(0, levelMatch.index).trim();
  }

  const hasSlash = clean.includes("/");
  const lower = clean.toLowerCase();
  const isAIStudio2Api =
    !hasSlash || lower.startsWith("aistudio2api/") || lower.startsWith("as2a/");

  let modelId = clean;
  if (lower.startsWith("aistudio2api/")) {
    modelId = clean.slice("aistudio2api/".length);
  } else if (lower.startsWith("as2a/")) {
    modelId = clean.slice("as2a/".length);
  }

  return {
    isAIStudio2Api,
    modelId: modelId || "gemini-3.8-flash",
    rawValue: extractedLevel && hasSlash ? `${clean}(${extractedLevel})` : clean,
    thinkingLevel: extractedLevel,
  };
}

function extractTextFromCompletion(data) {
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("")
      .trim();
  }
  return "";
}

/**
 * Direct call to local AIStudio2API service — bypasses 9Router's /api/v1/* pipeline
 * so Watchdog calls never pollute request logs or trigger self-monitoring loops.
 */
async function callAIStudio2ApiChat({ modelId, thinkingLevel, messages, maxTokens = 2048, timeoutMs = 15000 }) {
  const payload = {
    model: modelId,
    messages,
    temperature: 0.2,
    max_tokens: maxTokens,
    stream: false,
  };
  if (thinkingLevel && thinkingLevel !== "auto" && thinkingLevel !== "none") {
    payload.reasoning_effort = thinkingLevel === "extra" ? "extra_high" : thinkingLevel;
  }

  const res = await fetchAIStudio2Api("/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    timeoutMs,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`AIStudio2API HTTP ${res.status}: ${redactSecrets(errText).slice(0, 180)}`);
  }

  const json = await res.json();
  const text = extractTextFromCompletion(json);
  if (!text) throw new Error("AIStudio2API trả về nội dung rỗng");
  return text;
}

/**
 * Optional fallback model call via local 9Router endpoint when AIStudio2API is offline.
 */
async function callLocalRouterChat({ modelValue, messages, maxTokens = 2048, timeoutMs = 45000 }) {
  const port = process.env.PORT || 20128;
  const baseUrl = `http://127.0.0.1:${port}`;
  const headers = {
    "Content-Type": "application/json",
    "x-9router-watchdog": "1",
  };

  try {
    const keys = await getApiKeys();
    const activeKey = (keys || []).find((k) => k?.key && k.isActive !== false) || keys?.[0];
    if (activeKey?.key) {
      headers.Authorization = `Bearer ${activeKey.key}`;
    }
  } catch {
    // local router may run with auth disabled
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: modelValue,
        messages,
        temperature: 0.2,
        max_tokens: maxTokens,
        stream: false,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Fallback model HTTP ${res.status}: ${redactSecrets(errText).slice(0, 180)}`);
    }
    const json = await res.json();
    const text = extractTextFromCompletion(json);
    if (!text) throw new Error("Model dự phòng trả về nội dung rỗng");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export function extractJsonObject(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;

  // Strip fenced ```json ... ``` blocks if present
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch {
    // Locate outermost balanced JSON object
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeParsedReport(parsed, snapshot, detection, { trigger, engine, modelUsed, durationMs }) {
  const validSeverities = new Set(["ok", "warning", "critical"]);
  const validLayers = new Set(["console", "requests", "providers", "sidecars"]);

  let severity = validSeverities.has(parsed?.severity) ? parsed.severity : detection.severity;
  // Never downgrade a deterministic critical failure (e.g. provider 100% down) to "ok"
  if (compareSeverity(detection.severity, severity) > 0 && detection.findings.length > 0) {
    severity = detection.severity;
  }

  const issues = Array.isArray(parsed?.issues)
    ? parsed.issues.slice(0, 12).map((item) => ({
        severity: item?.severity === "critical" ? "critical" : "warning",
        layer: validLayers.has(item?.layer) ? item.layer : "console",
        title: String(item?.title || "Sự cố hệ thống").slice(0, 160),
        rootCause: String(item?.rootCause || item?.detail || "").slice(0, 1200),
        evidence: Array.isArray(item?.evidence)
          ? item.evidence.slice(0, 4).map((e) => redactSecrets(String(e)).slice(0, 260))
          : [],
        suggestedFix: String(item?.suggestedFix || item?.suggestedAction || "").slice(0, 800),
        route: VALID_ROUTES.has(item?.route) ? item.route : "/dashboard",
      }))
    : [];

  return {
    trigger,
    severity,
    status: severity === "ok" ? "resolved" : "open",
    signature: detection.signature,
    engine,
    modelUsed,
    durationMs,
    title: String(parsed?.title || "Báo cáo giám sát hệ thống 9Router").slice(0, 200),
    summary: String(parsed?.summary || "").slice(0, 4000),
    issues,
    metrics: detection.metrics,
    snapshot,
  };
}

function buildTelemetryPromptPayload(snapshot, detection, trigger) {
  return JSON.stringify(
    {
      trigger,
      collectedAt: snapshot.collectedAt,
      deterministicFindings: detection.findings,
      metrics: detection.metrics,
      telemetry: {
        console: snapshot.console,
        requests: snapshot.requests,
        providers: snapshot.providers,
        sidecars: snapshot.sidecars,
      },
    },
    null,
    2
  ).slice(0, 28000);
}

function isAIStudio2ApiUnderOverloadStorm(snapshot) {
  const recentErrors = Array.isArray(snapshot?.requests?.recentErrors) ? snapshot.requests.recentErrors : [];
  let stormHits = 0;
  for (const err of recentErrors) {
    if (String(err?.provider || "").toLowerCase() !== "aistudio2api") continue;
    const st = Number(err?.status || 0);
    if (st === 503 || st === 529 || st === 429) {
      stormHits += 1;
      if (stormHits >= 5) return true;
    }
  }
  return false;
}

/**
 * Run AI analysis with primary AIStudio2API model -> optional fallback model -> deterministic rule-based fallback.
 */
export async function analyzeWithWatchdogAI(snapshot, detection, config = {}, { trigger = "manual" } = {}) {
  const startedAt = Date.now();
  const primarySpec = parseWatchdogModelSpec(config.model || "gemini-3.8-flash", config.thinkingLevel || "low");
  const messages = [
    { role: "system", content: SYSTEM_ANALYST_PROMPT },
    {
      role: "user",
      content: `Hãy phân tích snapshot telemetry 9Router sau đây và trả về JSON theo đúng schema:\n\n${buildTelemetryPromptPayload(snapshot, detection, trigger)}`,
    },
  ];

  const errors = [];

  // 1. Try primary model (AIStudio2API direct by default).
  // Skip hammering AIStudio2API when AIStudio2API itself is actively in a 503/429 storm
  // so Watchdog never steals satellite slots or stalls for 45-75s during upstream spikes.
  const skipPrimaryDueToStorm =
    trigger !== "manual" && primarySpec.isAIStudio2Api && isAIStudio2ApiUnderOverloadStorm(snapshot);

  if (skipPrimaryDueToStorm) {
    errors.push(`Primary(${primarySpec.modelId}): bỏ qua tạm thời do AIStudio2API đang có bão 503/429`);
  } else {
    try {
      const raw = primarySpec.isAIStudio2Api
        ? await callAIStudio2ApiChat({
            modelId: primarySpec.modelId,
            thinkingLevel: primarySpec.thinkingLevel,
            messages,
          })
        : await callLocalRouterChat({
            modelValue: primarySpec.rawValue,
            messages,
          });

      const parsed = extractJsonObject(raw);
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Phản hồi từ AI không phải JSON hợp lệ");
      }
      return sanitizeParsedReport(parsed, snapshot, detection, {
        trigger,
        engine: primarySpec.isAIStudio2Api ? "aistudio2api" : "custom-model",
        modelUsed: primarySpec.isAIStudio2Api
          ? `aistudio2api/${primarySpec.modelId}`
          : primarySpec.rawValue,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      errors.push(`Primary(${primarySpec.modelId}): ${err?.message || String(err)}`);
    }
  }

  // 2. Try optional fallback model if configured
  const fallbackRaw = String(config.fallbackModel || "").trim();
  if (fallbackRaw) {
    try {
      const fbSpec = parseWatchdogModelSpec(fallbackRaw, "low");
      const raw = fbSpec.isAIStudio2Api
        ? await callAIStudio2ApiChat({
            modelId: fbSpec.modelId,
            thinkingLevel: fbSpec.thinkingLevel,
            messages,
          })
        : await callLocalRouterChat({
            modelValue: fbSpec.rawValue,
            messages,
          });
      const parsed = extractJsonObject(raw);
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Phản hồi từ model dự phòng không phải JSON hợp lệ");
      }
      return sanitizeParsedReport(parsed, snapshot, detection, {
        trigger,
        engine: "fallback-model",
        modelUsed: fbSpec.rawValue,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      errors.push(`Fallback(${fallbackRaw}): ${err?.message || String(err)}`);
    }
  }

  // 3. Always succeed with deterministic rule-based Vietnamese report
  const fallbackReport = buildRuleBasedReport(snapshot, detection, {
    trigger,
    fallbackReason: errors.join(" | "),
  });
  return {
    ...fallbackReport,
    durationMs: Date.now() - startedAt,
  };
}

/**
 * Interactive Q&A grounded directly in a saved Watchdog report's snapshot & issues.
 */
export async function askWatchdogQuestion(report, question, config = {}) {
  const cleanQuestion = String(question || "").trim();
  if (!cleanQuestion) throw new Error("Vui lòng nhập câu hỏi");

  const contextBlock = JSON.stringify(
    {
      reportTitle: report.title,
      severity: report.severity,
      createdAt: report.createdAt,
      summary: report.summary,
      issues: report.issues || [],
      metrics: report.metrics || {},
      snapshot: report.snapshot || {},
    },
    null,
    2
  ).slice(0, 24000);

  const history = Array.isArray(report.chatHistory) ? report.chatHistory.slice(-8) : [];
  const messages = [
    { role: "system", content: SYSTEM_QA_PROMPT },
    {
      role: "user",
      content: `Ngữ cảnh báo cáo & snapshot telemetry 9Router:\n${contextBlock}`,
    },
    {
      role: "assistant",
      content: "Đã nắm rõ toàn bộ snapshot và danh sách sự cố của báo cáo này. Bạn muốn kiểm tra sâu phần nào?",
    },
    ...history.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || ""),
    })),
    { role: "user", content: cleanQuestion },
  ];

  const primarySpec = parseWatchdogModelSpec(config.model || "gemini-3.8-flash", config.thinkingLevel || "low");

  try {
    const answer = primarySpec.isAIStudio2Api
      ? await callAIStudio2ApiChat({
          modelId: primarySpec.modelId,
          thinkingLevel: primarySpec.thinkingLevel,
          messages,
          maxTokens: 1536,
        })
      : await callLocalRouterChat({
          modelValue: primarySpec.rawValue,
          messages,
          maxTokens: 1536,
        });
    return {
      answer,
      engine: primarySpec.isAIStudio2Api ? "aistudio2api" : "custom-model",
      modelUsed: primarySpec.isAIStudio2Api ? `aistudio2api/${primarySpec.modelId}` : primarySpec.rawValue,
    };
  } catch (primaryErr) {
    const fallbackRaw = String(config.fallbackModel || "").trim();
    if (fallbackRaw) {
      const fbSpec = parseWatchdogModelSpec(fallbackRaw, "low");
      const answer = fbSpec.isAIStudio2Api
        ? await callAIStudio2ApiChat({
            modelId: fbSpec.modelId,
            thinkingLevel: fbSpec.thinkingLevel,
            messages,
            maxTokens: 1536,
          })
        : await callLocalRouterChat({
            modelValue: fbSpec.rawValue,
            messages,
            maxTokens: 1536,
          });
      return {
        answer,
        engine: "fallback-model",
        modelUsed: fbSpec.rawValue,
      };
    }
    throw new Error(
      `Không gọi được AIStudio2API (${primarySpec.modelId}): ${primaryErr?.message || String(primaryErr)}`
    );
  }
}
