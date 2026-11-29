// Strip Antigravity IDE's two-line timestamp header from tool outputs so
// RTK filters, TOON JSON detection, and ToolDedup hashes see the real payload.
const ANTIGRAVITY_TOOL_ENVELOPE_RE =
  /^[ \t]*Created At:[ \t]*\S[^\r\n]*\r?\n[ \t]*Completed At:[ \t]*\S[^\r\n]*(?:(?:\r?\n)+|$)/;

/**
 * Separate Antigravity IDE's leading `Created At:` / `Completed At:` envelope
 * from the tool output body.
 * @param {string} text
 * @returns {{ prefix: string, body: string, stripped: boolean }}
 */
export function stripAntigravityToolEnvelope(text) {
  if (typeof text !== "string" || text.length === 0) {
    return { prefix: "", body: typeof text === "string" ? text : "", stripped: false };
  }
  const match = text.match(ANTIGRAVITY_TOOL_ENVELOPE_RE);
  if (!match) {
    return { prefix: "", body: text, stripped: false };
  }
  const prefix = match[0];
  return {
    prefix,
    body: text.slice(prefix.length),
    stripped: true,
  };
}
