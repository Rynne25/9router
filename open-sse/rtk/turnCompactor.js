/**
 * Compact older turns in an OpenAI Responses API `input` array when the number
 * of assistant turns exceeds `maxAssistantTurns`. Preserves leading system/developer
 * items and keeps the most recent `keepAssistantTurns` turns aligned on a user-message
 * boundary so `function_call` / `function_call_output` pairs remain intact.
 */
function summarizeInputItem(item) {
  if (!item || typeof item !== "object") return "";
  if (item.type === "function_call") {
    const args = typeof item.arguments === "string" ? item.arguments.slice(0, 160) : "";
    return `[tool_call:${item.name || "unknown"}] ${args}`;
  }
  if (item.type === "function_call_output") {
    const out = typeof item.output === "string" ? item.output.slice(0, 240) : JSON.stringify(item.output || "").slice(0, 240);
    return `[tool_result] ${out}`;
  }
  const role = item.role || item.type || "msg";
  let text = "";
  if (typeof item.content === "string") {
    text = item.content;
  } else if (Array.isArray(item.content)) {
    text = item.content
      .map((part) => (typeof part?.text === "string" ? part.text : part?.type === "input_image" ? "[image]" : ""))
      .filter(Boolean)
      .join(" ");
  }
  if (!text) return "";
  return `${role}: ${text.slice(0, 500)}`;
}

function isModelTurnItem(item) {
  return item?.role === "assistant" || item?.type === "function_call";
}

function isUserBoundary(item) {
  return item?.role === "user" && (!item?.type || item?.type === "message");
}

export function compactResponsesInputForTurnLimit(input, maxModelTurns = 65, keepModelTurns = 40) {
  if (!Array.isArray(input) || input.length === 0) return { input, compacted: false };

  const modelTurnCount = input.filter(isModelTurnItem).length;
  if (modelTurnCount <= maxModelTurns) return { input, compacted: false };

  let prefixEnd = 0;
  while (prefixEnd < input.length && (input[prefixEnd]?.role === "system" || input[prefixEnd]?.role === "developer")) {
    prefixEnd += 1;
  }

  let seenTurns = 0;
  let cutIndex = -1;
  let fallbackCutIndex = -1;
  for (let i = input.length - 1; i >= prefixEnd; i--) {
    if (isModelTurnItem(input[i])) {
      seenTurns += 1;
    }
    if (seenTurns >= keepModelTurns) {
      if (fallbackCutIndex === -1 && (input[i]?.type === "function_call" || input[i]?.role === "assistant")) {
        fallbackCutIndex = i;
      }
      if (isUserBoundary(input[i])) {
        cutIndex = i;
        break;
      }
    }
  }
  if (cutIndex <= prefixEnd) cutIndex = fallbackCutIndex;

  if (cutIndex <= prefixEnd) return { input, compacted: false };

  const summaryLines = input
    .slice(prefixEnd, cutIndex)
    .map(summarizeInputItem)
    .filter(Boolean);

  if (summaryLines.length === 0) {
    return { input: [...input.slice(0, prefixEnd), ...input.slice(cutIndex)], compacted: true };
  }

  const maxChars = 16000;
  let summaryText = summaryLines.join("\n");
  if (summaryText.length > maxChars) {
    summaryText = summaryText.slice(summaryText.length - maxChars);
  }

  const compactedItem = {
    type: "message",
    role: "user",
    content: [
      {
        type: "input_text",
        text: `[Earlier conversation turns compacted to stay under provider turn limit]:\n${summaryText}`,
      },
    ],
  };

  return {
    input: [...input.slice(0, prefixEnd), compactedItem, ...input.slice(cutIndex)],
    compacted: true,
    beforeAssistantTurns: modelTurnCount,
    afterAssistantTurns: input.slice(cutIndex).filter(isModelTurnItem).length,
  };
}
