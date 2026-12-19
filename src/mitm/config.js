// All intercepted domains + URL patterns per tool

const fs = require("fs");

const IS_DEV = process.env.NODE_ENV === "development";

// Resolve lsof absolute path — packaged apps / sudo secure_path may strip /usr/sbin from PATH
const LSOF_BIN = (() => {
  if (process.platform === "win32") return null;
  for (const p of ["/usr/sbin/lsof", "/usr/bin/lsof", "/sbin/lsof"]) {
    try { fs.accessSync(p, fs.constants.X_OK); return p; } catch { /* try next */ }
  }
  return "lsof"; // last-resort fallback (depends on PATH)
})();

const TARGET_HOSTS = [
  "daily-cloudcode-pa.googleapis.com",
  "cloudcode-pa.googleapis.com",
  "api.individual.githubcopilot.com",
  "q.us-east-1.amazonaws.com",
  "codewhisperer.us-east-1.amazonaws.com",
  "runtime.us-east-1.kiro.dev",
  "api2.cursor.sh",
];

const URL_PATTERNS = {
  antigravity: [":generateContent", ":streamGenerateContent"],
  copilot: ["/chat/completions", "/v1/messages", "/responses"],
  // Legacy path form. Kiro IDE 1.0.228+ posts to `/` with x-amz-target instead —
  // see isChatRequest() for the header-based match.
  kiro: ["/generateAssistantResponse"],
  cursor: ["/BidiAppend", "/RunSSE", "/RunPoll", "/Run"],
};

/**
 * Whether this request is a chat turn we should intercept (vs passthrough).
 * Kiro Runtime moved GenerateAssistantResponse from path `/generateAssistantResponse`
 * to `POST /` + `x-amz-target: KiroRuntimeService.GenerateAssistantResponse`
 * (verified via live mitmproxy capture of Kiro IDE 1.0.228).
 */
function isChatRequest(tool, req) {
  const patterns = URL_PATTERNS[tool] || [];
  if (patterns.some((p) => (req.url || "").includes(p))) return true;
  if (tool === "kiro") {
    const target = String(req.headers?.["x-amz-target"] || "");
    return target.includes("GenerateAssistantResponse");
  }
  return false;
}

// Synonym map: rawModel from request → canonical alias key in mitmAlias DB
const MODEL_SYNONYMS = {
  antigravity: {
    "gemini-default": "gemini-4-hydrogen-medium",
    "gemini-3.5-flash-lite": "gemini-3.5-flash-lite",
    "gemini-helium": "gemini-helium",
    "gemini-helium-extra": "gemini-helium-extra",
    "gemini-helium-xhigh": "gemini-helium-xhigh",
    "gemini-helium-high": "gemini-helium-high",
    "gemini-helium-medium": "gemini-helium-medium",
    "gemini-helium-low": "gemini-helium-low",
    "gemini-helium-minimal": "gemini-helium-minimal",
    "gemini-4-neon": "gemini-4-neon",
    "gemini-4-neon-extra": "gemini-4-neon-extra",
    "gemini-4-neon-xhigh": "gemini-4-neon-xhigh",
    "gemini-4-neon-high": "gemini-4-neon-high",
    "gemini-4-neon-medium": "gemini-4-neon-medium",
    "gemini-4-neon-low": "gemini-4-neon-low",
    "gemini-pro-orchestrator-neon": "gemini-pro-orchestrator-neon",
    "gemini-pro-orchestrator-argon": "gemini-pro-orchestrator-argon",
    "gemini-pro-orchestrator-carbon": "gemini-pro-orchestrator-carbon",
    "claude-opus-5-5-orchestrator": "claude-opus-5-5-orchestrator",
    "gemini-4-argon-extra": "gemini-4-argon-extra",
    "gemini-4-argon": "gemini-4-argon",
    "gemini-4-argon-high": "gemini-4-argon-high",
    "gemini-4-argon-medium": "gemini-4-argon-medium",
    "gemini-4-argon-low": "gemini-4-argon-low",
    "gemini-4-hydrogen-extra": "gemini-4-hydrogen-extra",
    "gemini-4-hydrogen": "gemini-4-hydrogen",
    "gemini-4-hydrogen-high": "gemini-4-hydrogen-high",
    "gemini-4-hydrogen-xhigh": "gemini-4-hydrogen-xhigh",
    "gemini-4-hydrogen-medium": "gemini-4-hydrogen-medium",
    "gemini-4-hydrogen-low": "gemini-4-hydrogen-low",
    "gemini-4-carbon-extra": "gemini-4-carbon-extra",
    "gemini-4-carbon-xhigh": "gemini-4-carbon-xhigh",
    "gemini-4-carbon": "gemini-4-carbon",
    "gemini-4-carbon-high": "gemini-4-carbon-high",
    "gemini-4-carbon-medium": "gemini-4-carbon-medium",
    "gemini-4-carbon-low": "gemini-4-carbon-low",
    "claude-sonnet-5-5-extra": "claude-sonnet-5-5-extra",
    "claude-sonnet-5.5-extra": "claude-sonnet-5-5-extra",
    "claude-sonnet-5-5-high": "claude-sonnet-5-5-high",
    "claude-sonnet-5-5-medium": "claude-sonnet-5-5-medium",
    "claude-sonnet-5-5-low": "claude-sonnet-5-5-low",
    "claude-sonnet-5-5": "claude-sonnet-5-5",
    "claude-sonnet-5.5": "claude-sonnet-5-5",
    "claude-sonnet-5.5-high": "claude-sonnet-5-5-high",
    "claude-sonnet-5.5-medium": "claude-sonnet-5-5-medium",
    "claude-sonnet-5.5-low": "claude-sonnet-5-5-low",
    "claude-sonnet-5-5-thinking": "claude-sonnet-5-5",
    "claude-sonnet-5.5-thinking": "claude-sonnet-5-5",
    "claude-opus-5-5-extra": "claude-opus-5-5-extra",
    "claude-opus-5.5-extra": "claude-opus-5-5-extra",
    "claude-opus-5-5-high": "claude-opus-5-5-high",
    "claude-opus-5-5-medium": "claude-opus-5-5-medium",
    "claude-opus-5-5-low": "claude-opus-5-5-low",
    "claude-opus-5-5": "claude-opus-5-5",
    "claude-opus-5.5": "claude-opus-5-5",
    "claude-opus-5.5-high": "claude-opus-5-5-high",
    "claude-opus-5.5-medium": "claude-opus-5-5-medium",
    "claude-opus-5.5-low": "claude-opus-5-5-low",
    "claude-opus-5-5-thinking": "claude-opus-5-5",
    "claude-opus-5.5-thinking": "claude-opus-5-5",
    "claude-sonnet-4.6": "claude-sonnet-4-6",
    "claude-sonnet-4-6": "claude-sonnet-4-6",
    "claude-opus-4.6": "claude-opus-4-6",
    "claude-opus-4-6": "claude-opus-4-6",
    "claude-opus-4.6-thinking": "claude-opus-4-6-thinking",
    "claude-opus-4-6-thinking": "claude-opus-4-6-thinking",
    "gpt-oss-120b-medium": "gpt-oss-120b-medium",
    "gpt-oss-120b": "gpt-oss-120b-medium",
  },
};

// Pattern fallback: rawModel regex → canonical alias key (when exact + prefix match fail)
// Order matters: more specific patterns first. Catches AG renamed variants
const MODEL_PATTERNS = {
  antigravity: [
    { match: /orchestrator.*neon|neon.*orchestrator/i,             alias: "gemini-pro-orchestrator-neon" },
    { match: /orchestrator.*carbon|carbon.*orchestrator/i,         alias: "gemini-pro-orchestrator-carbon" },
    { match: /orchestrator.*argon|argon.*orchestrator/i,           alias: "gemini-pro-orchestrator-argon" },
    { match: /orchestrator.*opus|opus.*orchestrator/i,             alias: "claude-opus-5-5-orchestrator" },
    { match: /hydrogen.*extra|extra.*hydrogen/i,                   alias: "gemini-4-hydrogen-extra" },
    { match: /hydrogen.*xhigh|xhigh.*hydrogen/i,                   alias: "gemini-4-hydrogen-xhigh" },
    { match: /hydrogen.*high|high.*hydrogen/i,                     alias: "gemini-4-hydrogen-high" },
    { match: /hydrogen.*medium|medium.*hydrogen/i,                 alias: "gemini-4-hydrogen-medium" },
    { match: /hydrogen.*low|low.*hydrogen/i,                       alias: "gemini-4-hydrogen-low" },
    { match: /hydrogen/i,                                          alias: "gemini-4-hydrogen" },
    { match: /carbon.*xhigh|xhigh.*carbon/i,                       alias: "gemini-4-carbon-xhigh" },
    { match: /carbon.*extra|extra.*carbon/i,                       alias: "gemini-4-carbon-extra" },
    { match: /carbon.*high|high.*carbon/i,                         alias: "gemini-4-carbon-high" },
    { match: /carbon.*medium|medium.*carbon/i,                     alias: "gemini-4-carbon-medium" },
    { match: /carbon.*low|low.*carbon/i,                           alias: "gemini-4-carbon-low" },
    { match: /carbon/i,                                            alias: "gemini-4-carbon" },
    { match: /helium.*extra|extra.*helium/i,                       alias: "gemini-helium-extra" },
    { match: /helium.*xhigh|xhigh.*helium/i,                       alias: "gemini-helium-xhigh" },
    { match: /helium.*high|high.*helium/i,                         alias: "gemini-helium-high" },
    { match: /helium.*medium|medium.*helium/i,                     alias: "gemini-helium-medium" },
    { match: /helium.*low|low.*helium/i,                           alias: "gemini-helium-low" },
    { match: /helium.*minimal|minimal.*helium/i,                   alias: "gemini-helium-minimal" },
    { match: /helium/i,                                            alias: "gemini-helium" },
    { match: /neon.*extra|extra.*neon/i,                           alias: "gemini-4-neon-extra" },
    { match: /neon.*xhigh|xhigh.*neon/i,                           alias: "gemini-4-neon-xhigh" },
    { match: /neon.*high|high.*neon/i,                             alias: "gemini-4-neon-high" },
    { match: /neon.*medium|medium.*neon/i,                         alias: "gemini-4-neon-medium" },
    { match: /neon.*low|low.*neon/i,                               alias: "gemini-4-neon-low" },
    { match: /neon/i,                                              alias: "gemini-4-neon" },
    { match: /argon.*extra|extra.*argon/i,                         alias: "gemini-4-argon-extra" },
    { match: /argon.*high|high.*argon/i,                           alias: "gemini-4-argon-high" },
    { match: /argon.*medium|medium.*argon/i,                       alias: "gemini-4-argon-medium" },
    { match: /argon.*low|low.*argon/i,                             alias: "gemini-4-argon-low" },
    { match: /argon/i,                                             alias: "gemini-4-argon" },
    { match: /flash.*lite|lite.*flash/i,                           alias: "gemini-3.5-flash-lite" },
    { match: /flash.*low|low.*flash/i,                             alias: "gemini-4-hydrogen-low" },
    { match: /flash.*medium|medium.*flash/i,                       alias: "gemini-4-hydrogen-medium" },
    { match: /flash.*high|high.*flash|flash.*agent|agent.*flash/i, alias: "gemini-4-hydrogen-high" },
    { match: /flash/i,                                             alias: "gemini-4-hydrogen" },
    { match: /opus.*5[.-]5.*extra|5[.-]5.*opus.*extra/i,           alias: "claude-opus-5-5-extra" },
    { match: /opus.*5[.-]5.*high|5[.-]5.*opus.*high/i,             alias: "claude-opus-5-5-high" },
    { match: /opus.*5[.-]5.*medium|5[.-]5.*opus.*medium/i,         alias: "claude-opus-5-5-medium" },
    { match: /opus.*5[.-]5.*low|5[.-]5.*opus.*low/i,               alias: "claude-opus-5-5-low" },
    { match: /sonnet.*5[.-]5.*extra|5[.-]5.*sonnet.*extra/i,       alias: "claude-sonnet-5-5-extra" },
    { match: /sonnet.*5[.-]5.*high|5[.-]5.*sonnet.*high/i,         alias: "claude-sonnet-5-5-high" },
    { match: /sonnet.*5[.-]5.*medium|5[.-]5.*sonnet.*medium/i,     alias: "claude-sonnet-5-5-medium" },
    { match: /sonnet.*5[.-]5.*low|5[.-]5.*sonnet.*low/i,           alias: "claude-sonnet-5-5-low" },
    { match: /opus.*5[.-]5|5[.-]5.*opus/i,                         alias: "claude-opus-5-5" },
    { match: /sonnet.*5[.-]5|5[.-]5.*sonnet/i,                     alias: "claude-sonnet-5-5" },
    { match: /opus.*4[.-]6/i,                                      alias: "claude-opus-4-6-thinking" },
      { match: /opus.*thinking|thinking.*opus/i,                     alias: "claude-opus-4-6-thinking" },
    { match: /opus/i,                                              alias: "claude-opus-4-6" },
    { match: /sonnet|claude/i,                                     alias: "claude-sonnet-4-6" },
    { match: /gpt-oss/i,                                           alias: "gpt-oss-120b-medium" },
  ],
};

// Models that must NEVER be re-routed — always passthrough to the real upstream, even when
// the tool's other models are mapped. Antigravity's tab-autocomplete (`tab_jump_flash_lite_preview`,
// `tab_flash_lite_preview`, requestType tab/tab_jump) is latency-critical inline completion; routing
// it through 9Router to an external chat model makes typing laggy and burns provider quota per
// keystroke. Without this guard the broad `flash` pattern in MODEL_PATTERNS hijacks them onto the
// flash-agent slot. Verified via MITM dump capture of streamGenerateContent (see AI_JOURNAL).
const MODEL_NO_MAP = {
  antigravity: [/^tab[_-]/i],
};

// URL substrings whose request/response should NOT be dumped to file (telemetry, polling, empty)
const LOG_BLACKLIST_URL_PARTS = [
  "recordCodeAssistMetrics",
  "recordTrajectoryAnalytics",
  "fetchAdminControls",
  "listExperiments",
  "fetchUserInfo",
];

function getToolForHost(host) {
  const h = (host || "").split(":")[0];
  if (h === "api.individual.githubcopilot.com") return "copilot";
  if (h === "daily-cloudcode-pa.googleapis.com" || h === "cloudcode-pa.googleapis.com") return "antigravity";
  if (h === "q.us-east-1.amazonaws.com" || h === "codewhisperer.us-east-1.amazonaws.com" || h === "runtime.us-east-1.kiro.dev") return "kiro";
  if (h === "api2.cursor.sh") return "cursor";
  return null;
}

function isBinaryData(buffer) {
  if (!buffer || buffer.length === 0) return false;
  const sample = buffer.slice(0, Math.min(100, buffer.length));
  let nonPrintable = 0;
  for (let i = 0; i < sample.length; i++) {
    const byte = sample[i];
    if (byte < 0x20 && byte !== 0x09 && byte !== 0x0A && byte !== 0x0D) {
      nonPrintable++;
    }
    if (byte > 0x7E) nonPrintable++;
  }
  return (nonPrintable / sample.length) > 0.3;
}

// Extract model from URL path (Gemini), body (OpenAI/Anthropic), or Kiro conversationState.
function extractModel(url, body) {
  const urlMatch = url.match(/\/models\/([^/:]+)/);
  const urlModel = urlMatch?.[1] || null;

  if (isBinaryData(body)) return urlModel;

  try {
    const parsed = JSON.parse(body.toString());
    if (parsed.conversationState) {
      return parsed.conversationState.currentMessage?.userInputMessage?.modelId || null;
    }
    const model = urlModel || parsed.model || null;
    const cleanModelName = String(model || "").replace(/^models\//, "");
    const rawLevel = parsed.request?.generationConfig?.thinkingConfig?.thinkingLevel
      || parsed.generationConfig?.thinkingConfig?.thinkingLevel;
    if (cleanModelName === "gemini-3.6-flash-tiered" || cleanModelName === "gemini-3.7-flash-tiered") {
      const ver = cleanModelName.includes("3.7") ? "3.7" : "3.6";
      const lowerLevel = String(rawLevel || "").toLowerCase();
      const level = ["high", "medium", "low"].includes(lowerLevel)
        ? lowerLevel
        : (lowerLevel === "xhigh" || lowerLevel === "extra" || lowerLevel === "max" ? "high" : "medium");
      return `gemini-${ver}-flash-${level}`;
    }
    const TIERED_BASE_MODELS = new Set([
      "gemini-4-neon",
      "gemini-4-hydrogen",
      "gemini-4-argon",
      "gemini-4-carbon",
      "claude-opus-5-5",
      "claude-sonnet-5-5",
    ]);
    if (rawLevel !== undefined && rawLevel !== null && TIERED_BASE_MODELS.has(cleanModelName)) {
      const lowerLevel = String(rawLevel).toLowerCase().trim();
      let suffix = "";
      if (lowerLevel === "low" || lowerLevel === "minimal" || lowerLevel === "1") {
        suffix = "low";
      } else if (lowerLevel === "medium" || lowerLevel === "2") {
        suffix = "medium";
      } else if (lowerLevel === "high" || lowerLevel === "3") {
        suffix = "high";
      } else if (lowerLevel === "xhigh" || lowerLevel === "extra" || lowerLevel === "max" || lowerLevel === "100") {
        suffix = lowerLevel === "extra" ? "extra" : "xhigh";
      }
      if (suffix) return `${cleanModelName}-${suffix}`;
    }
    return model;
  } catch {
    return urlModel;
  }
}

module.exports = { IS_DEV, LSOF_BIN, TARGET_HOSTS, URL_PATTERNS, MODEL_SYNONYMS, MODEL_PATTERNS, MODEL_NO_MAP, LOG_BLACKLIST_URL_PARTS, getToolForHost, isChatRequest, extractModel };
