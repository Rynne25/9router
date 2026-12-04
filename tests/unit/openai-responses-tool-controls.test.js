import { describe, expect, it } from "vitest";
import { openaiToOpenAIResponsesRequest } from "../../open-sse/translator/request/openai-responses.js";

const messages = [{ role: "user", content: "Use lookup" }];

/** Convert a Chat request without contacting an upstream. */
function convert(fields = {}) {
  return openaiToOpenAIResponsesRequest("test-model", { messages, ...fields }, false);
}

describe("Chat to Responses tool controls", () => {
  it.each([false, true])("preserves parallel_tool_calls=%s", (parallelToolCalls) => {
    expect(convert({ parallel_tool_calls: parallelToolCalls }).parallel_tool_calls).toBe(parallelToolCalls);
  });
  it.each(["auto", "none", "required"])("preserves tool_choice=%s", (toolChoice) => {
    expect(convert({ tool_choice: toolChoice }).tool_choice).toBe(toolChoice);
  });
  it("flattens a forced Chat function choice without changing the request", () => {
    const toolChoice = { type: "function", function: { name: "lookup" } };
    expect(convert({ tool_choice: toolChoice }).tool_choice).toEqual({ type: "function", name: "lookup" });
    expect(toolChoice).toEqual({ type: "function", function: { name: "lookup" } });
  });
  it("keeps an already flat function choice", () => {
    const toolChoice = { type: "function", name: "lookup" };
    expect(convert({ tool_choice: toolChoice }).tool_choice).toEqual(toolChoice);
  });
  it("does not add unspecified controls", () => {
    const result = convert();
    expect(result).not.toHaveProperty("tool_choice");
    expect(result).not.toHaveProperty("parallel_tool_calls");
  });
  it("preserves native Responses controls", () => {
    const toolChoice = { type: "function", name: "lookup" };
    const result = openaiToOpenAIResponsesRequest("test-model", {
      input: "Use lookup", tool_choice: toolChoice, parallel_tool_calls: false,
    }, false);
    expect(result.tool_choice).toEqual(toolChoice);
    expect(result.parallel_tool_calls).toBe(false);
  });
});
