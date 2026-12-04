import { register } from "../index.js";
import { FORMATS } from "../formats.js";
import {
  DEFAULT_SAFETY_SETTINGS,
  cleanJSONSchemaForAntigravity,
  normalizeGeminiContents,
  sanitizeFunctionResponsePayload,
} from "../formats/gemini.js";
import { GEMINI_ROLE } from "../schema/index.js";

function sanitizeGeminiFunctionName(name) {
  if (!name) return "_unknown";
  let sanitized = String(name).replace(/[^a-zA-Z0-9_.:\-]/g, "_");
  if (!/^[a-zA-Z_]/.test(sanitized)) {
    sanitized = "_" + sanitized;
  }
  return sanitized.substring(0, 64);
}

function normalizePart(part) {
  if (!part || typeof part !== "object") return null;
  const normalized = {};

  if (part.thought === true) normalized.thought = true;
  const sig = part.thoughtSignature || part.thought_signature;
  if (typeof sig === "string" && sig) normalized.thoughtSignature = sig;

  if (part.text !== undefined) {
    normalized.text = String(part.text);
  } else if (part.inlineData || part.inline_data) {
    const inline = part.inlineData || part.inline_data;
    if (!inline?.data) return null;
    normalized.inlineData = {
      mimeType: inline.mimeType || inline.mime_type || "application/octet-stream",
      data: inline.data,
    };
  } else if (part.fileData || part.file_data) {
    const file = part.fileData || part.file_data;
    if (!file?.fileUri && !file?.file_uri) return null;
    normalized.fileData = {
      mimeType: file.mimeType || file.mime_type || "application/octet-stream",
      fileUri: file.fileUri || file.file_uri,
    };
  } else if (part.functionCall) {
    normalized.functionCall = {
      ...(part.functionCall.id ? { id: part.functionCall.id } : {}),
      name: sanitizeGeminiFunctionName(part.functionCall.name),
      args: part.functionCall.args && typeof part.functionCall.args === "object"
        ? part.functionCall.args
        : {},
    };
  } else if (part.functionResponse) {
    const rawResp = part.functionResponse.response;
    const responseObj = rawResp && typeof rawResp === "object" && !Array.isArray(rawResp)
      ? sanitizeFunctionResponsePayload(rawResp)
      : { result: rawResp ?? "" };
    normalized.functionResponse = {
      ...(part.functionResponse.id ? { id: part.functionResponse.id } : {}),
      name: sanitizeGeminiFunctionName(part.functionResponse.name),
      response: responseObj,
    };
  } else if (part.executableCode) {
    normalized.executableCode = part.executableCode;
  } else if (part.codeExecutionResult) {
    normalized.codeExecutionResult = part.codeExecutionResult;
  } else if (!normalized.thoughtSignature) {
    return null;
  }

  if (part.videoMetadata) normalized.videoMetadata = part.videoMetadata;
  if (part.mediaResolution) normalized.mediaResolution = part.mediaResolution;
  if (part.mediaProcessing) normalized.mediaProcessing = part.mediaProcessing;

  return normalized;
}

/**
 * Direct Antigravity → Gemini GenerateContent request translation.
 * Preserves thinkingConfig (thinkingLevel/thinkingBudget), thoughtSignature,
 * multimodal inlineData/fileData, Google Search/Code Execution/URL Context tools,
 * and function declarations without lossy OpenAI bridge conversion.
 */
export function antigravityToGeminiRequest(model, body) {
  const req = body?.request && typeof body.request === "object" ? body.request : (body || {});

  const rawContents = Array.isArray(req.contents)
    ? req.contents.map((c) => {
        const parts = Array.isArray(c?.parts) ? c.parts.map(normalizePart).filter(Boolean) : [];
        if (parts.length === 0) return null;
        let role = c.role || GEMINI_ROLE.USER;
        if (parts.some((p) => p.functionResponse)) {
          role = GEMINI_ROLE.USER;
        }
        return { role, parts };
      }).filter(Boolean)
    : [];

  const result = {
    model,
    contents: normalizeGeminiContents(rawContents, model),
    generationConfig: req.generationConfig && typeof req.generationConfig === "object"
      ? structuredClone(req.generationConfig)
      : {},
    safetySettings: Array.isArray(req.safetySettings) && req.safetySettings.length > 0
      ? req.safetySettings
      : DEFAULT_SAFETY_SETTINGS,
  };

  if (req.systemInstruction) {
    if (typeof req.systemInstruction === "string") {
      if (req.systemInstruction.trim()) {
        result.systemInstruction = { role: GEMINI_ROLE.USER, parts: [{ text: req.systemInstruction }] };
      }
    } else if (Array.isArray(req.systemInstruction.parts)) {
      const sysParts = req.systemInstruction.parts.map(normalizePart).filter(Boolean);
      if (sysParts.length > 0) {
        result.systemInstruction = {
          role: req.systemInstruction.role || GEMINI_ROLE.USER,
          parts: sysParts,
        };
      }
    }
  }

  if (Array.isArray(req.tools) && req.tools.length > 0) {
    const tools = [];
    const seenToolNames = new Set();
    const allDeclarations = [];

    for (const group of req.tools) {
      if (!group || typeof group !== "object") continue;
      if (Array.isArray(group.functionDeclarations)) {
        for (const fn of group.functionDeclarations) {
          if (!fn?.name) continue;
          const name = sanitizeGeminiFunctionName(fn.name);
          if (seenToolNames.has(name)) continue;
          seenToolNames.add(name);
          allDeclarations.push({
            name,
            description: fn.description || "",
            parameters: fn.parameters
              ? cleanJSONSchemaForAntigravity(structuredClone(fn.parameters))
              : { type: "object", properties: { reason: { type: "string", description: "Brief explanation" } }, required: ["reason"] },
          });
        }
      }
      for (const googleToolKey of [
        "googleSearch",
        "googleSearchRetrieval",
        "urlContext",
        "codeExecution",
        "googleMaps",
        "imageSearch",
      ]) {
        if (group[googleToolKey] !== undefined) {
          tools.push({ [googleToolKey]: group[googleToolKey] });
        }
      }
    }

    if (allDeclarations.length > 0) {
      tools.unshift({ functionDeclarations: allDeclarations });
    }
    if (tools.length > 0) {
      result.tools = tools;
    }
  }

  if (req.toolConfig && typeof req.toolConfig === "object" && result.tools?.length > 0) {
    result.toolConfig = structuredClone(req.toolConfig);
  }

  return result;
}

register(FORMATS.ANTIGRAVITY, FORMATS.GEMINI, antigravityToGeminiRequest, null);
