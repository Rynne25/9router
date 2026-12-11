const DEFAULT_MAX_TOOL_DESC_CHARS = 240;
const CODEMODE_MAX_TOOL_DESC_CHARS = 480;
const DEFAULT_MAX_PARAM_DESC_CHARS = 120;
const MAX_SCHEMA_DEPTH = 12;

const STRIP_SCHEMA_KEYS = new Set(["$schema", "$id", "$comment", "examples", "example", "title"]);
const CODEMODE_CORE_TOOLS = new Set(["call_tool_chain", "search_tools", "tools_info", "get_required_keys_for_tool"]);

export const UTCP_CODEMODE_HINT =
  "[UTCP Code Mode] Call search_tools(task_description, limit=5) first to discover tool names and TypeScript signatures, then run batched calls via call_tool_chain. Never call unfiltered list_tools or print __interfaces.";

function compactText(text, maxChars) {
  if (typeof text !== "string") return text;
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(1, maxChars - 3)).trimEnd()}...`;
}

function compactSchemaNode(node, maxParamDescChars, depth = 0) {
  if (!node || typeof node !== "object" || depth > MAX_SCHEMA_DEPTH) return false;

  if (Array.isArray(node)) {
    let changed = false;
    for (let i = 0; i < node.length; i++) {
      if (compactSchemaNode(node[i], maxParamDescChars, depth + 1)) changed = true;
    }
    return changed;
  }

  let changed = false;

  for (const key of STRIP_SCHEMA_KEYS) {
    if (Object.hasOwn(node, key)) {
      delete node[key];
      changed = true;
    }
  }

  if (typeof node.description === "string") {
    const nextDesc = compactText(node.description, maxParamDescChars);
    if (nextDesc !== node.description) {
      node.description = nextDesc;
      changed = true;
    }
  }

  if (node.properties && typeof node.properties === "object" && !Array.isArray(node.properties)) {
    for (const propKey of Object.keys(node.properties)) {
      if (compactSchemaNode(node.properties[propKey], maxParamDescChars, depth + 1)) changed = true;
    }
  }

  for (const mapKey of ["$defs", "definitions", "patternProperties"]) {
    const mapObj = node[mapKey];
    if (mapObj && typeof mapObj === "object" && !Array.isArray(mapObj)) {
      for (const entryKey of Object.keys(mapObj)) {
        if (compactSchemaNode(mapObj[entryKey], maxParamDescChars, depth + 1)) changed = true;
      }
    }
  }

  for (const subKey of ["items", "additionalProperties", "not", "if", "then", "else"]) {
    if (node[subKey] && typeof node[subKey] === "object") {
      if (compactSchemaNode(node[subKey], maxParamDescChars, depth + 1)) changed = true;
    }
  }

  for (const arrKey of ["anyOf", "oneOf", "allOf", "prefixItems"]) {
    if (Array.isArray(node[arrKey])) {
      for (let i = 0; i < node[arrKey].length; i++) {
        if (compactSchemaNode(node[arrKey][i], maxParamDescChars, depth + 1)) changed = true;
      }
    }
  }

  return changed;
}

function compactSingleDeclaration(decl, { maxToolDescChars, maxParamDescChars }) {
  if (!decl || typeof decl !== "object") return false;
  let changed = false;

  const name = typeof decl.name === "string" ? decl.name : "";
  const isCodeModeCore = CODEMODE_CORE_TOOLS.has(name) || name.startsWith("utcp-codemode");
  const descCap = isCodeModeCore ? Math.max(maxToolDescChars, CODEMODE_MAX_TOOL_DESC_CHARS) : maxToolDescChars;

  if (typeof decl.description === "string") {
    const nextDesc = compactText(decl.description, descCap);
    if (nextDesc !== decl.description) {
      decl.description = nextDesc;
      changed = true;
    }
  }

  for (const schemaKey of ["parameters", "input_schema", "parametersJsonSchema"]) {
    if (decl[schemaKey] && typeof decl[schemaKey] === "object") {
      if (compactSchemaNode(decl[schemaKey], maxParamDescChars, 0)) changed = true;
    }
  }

  return changed;
}

function collectToolContainers(body) {
  const containers = [];
  if (Array.isArray(body?.tools) && body.tools.length > 0) containers.push(body.tools);
  if (Array.isArray(body?.request?.tools) && body.request.tools.length > 0) containers.push(body.request.tools);
  return containers;
}

function extractToolNames(containers) {
  const names = [];
  for (const tools of containers) {
    for (const tool of tools) {
      if (!tool || typeof tool !== "object") continue;
      if (tool.type === "function" && tool.function?.name) {
        names.push(tool.function.name);
      } else if (typeof tool.name === "string") {
        names.push(tool.name);
      } else if (Array.isArray(tool.functionDeclarations)) {
        for (const fn of tool.functionDeclarations) {
          if (typeof fn?.name === "string") names.push(fn.name);
        }
      }
    }
  }
  return names;
}

function detectUtcpCodemode(names) {
  if (names.length === 0) return false;
  const nameSet = new Set(names);
  if (nameSet.has("call_tool_chain") && nameSet.has("search_tools")) return true;
  return names.some((n) => n.includes("call_tool_chain") || n.startsWith("utcp-codemode"));
}

/**
 * Deterministically compact tool declarations (descriptions + JSON schema metadata)
 * across OpenAI Chat/Responses, Claude, and Gemini/Antigravity payloads.
 * Never alters tool names, types, property keys, enums, defaults, or required fields.
 */
export function compactToolSchemas(
  body,
  {
    enabled = true,
    maxToolDescChars = DEFAULT_MAX_TOOL_DESC_CHARS,
    maxParamDescChars = DEFAULT_MAX_PARAM_DESC_CHARS,
  } = {}
) {
  if (!enabled || !body || typeof body !== "object") return null;

  const containers = collectToolContainers(body);
  if (containers.length === 0) return null;

  const names = extractToolNames(containers);
  const hasUtcpCodemode = detectUtcpCodemode(names);

  let bytesBefore = 0;
  try {
    bytesBefore = containers.reduce((sum, arr) => sum + JSON.stringify(arr).length, 0);
  } catch {
    return null;
  }

  let compactedTools = 0;
  const opts = { maxToolDescChars, maxParamDescChars };

  try {
    for (const tools of containers) {
      for (const tool of tools) {
        if (!tool || typeof tool !== "object") continue;

        if (tool.type === "function" && tool.function && typeof tool.function === "object") {
          if (compactSingleDeclaration(tool.function, opts)) compactedTools += 1;
          continue;
        }

        if (Array.isArray(tool.functionDeclarations)) {
          for (const decl of tool.functionDeclarations) {
            if (compactSingleDeclaration(decl, opts)) compactedTools += 1;
          }
          continue;
        }

        if (compactSingleDeclaration(tool, opts)) compactedTools += 1;
      }
    }
  } catch (e) {
    console.warn("[TOOL_SCHEMA] compactToolSchemas error:", e?.message || e);
    return null;
  }

  let bytesAfter = bytesBefore;
  try {
    bytesAfter = containers.reduce((sum, arr) => sum + JSON.stringify(arr).length, 0);
  } catch {
    bytesAfter = bytesBefore;
  }

  const saved = Math.max(0, bytesBefore - bytesAfter);
  const hits = saved > 0 ? compactedTools : 0;

  return {
    hits,
    compactedTools: hits,
    toolCount: names.length,
    bytesBefore,
    bytesAfter,
    saved,
    hasUtcpCodemode,
  };
}

export function formatToolSchemaLog(stats) {
  if (!stats || !stats.saved) return null;
  const pct = stats.bytesBefore > 0 ? ((stats.saved / stats.bytesBefore) * 100).toFixed(1) : "0";
  return `[TOOL_SCHEMA] saved ${stats.saved}B / ${stats.bytesBefore}B (${pct}%) compacted=${stats.compactedTools}/${stats.toolCount}`;
}
