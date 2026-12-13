import { describe, it, expect } from "vitest";
import { isAntigravityCompactRequest, downgradeThinkingForCompact } from "open-sse/handlers/chatCore.js";
import { FORMATS } from "open-sse/translator/formats.js";

describe("Antigravity /compact detection and thinking downgrade", () => {
  it("detects Antigravity continuation summary request in request.contents", () => {
    const body = {
      userAgent: "antigravity",
      request: {
        contents: [
          { role: "user", parts: [{ text: "hello" }] },
          { role: "model", parts: [{ text: "hi" }] },
          {
            role: "user",
            parts: [{ text: "Write a continuation summary that will allow you to resume. Wrap your response in <summary></summary> tags." }],
          },
        ],
      },
    };
    expect(isAntigravityCompactRequest(FORMATS.ANTIGRAVITY, body)).toBe(true);
  });

  it("ignores normal Antigravity turns and non-Antigravity requests", () => {
    const normalAg = {
      userAgent: "antigravity",
      request: {
        contents: [{ role: "user", parts: [{ text: "fix the bug in chat.js" }] }],
      },
    };
    expect(isAntigravityCompactRequest(FORMATS.ANTIGRAVITY, normalAg)).toBe(false);

    const nonAg = {
      messages: [{ role: "user", content: "Write a continuation summary" }],
    };
    expect(isAntigravityCompactRequest(FORMATS.OPENAI, nonAg)).toBe(false);
  });

  it("downgrades high/medium thinking effort to low and caps budgets to 1024", () => {
    const openaiBody = { reasoning_effort: "high", reasoning: { effort: "xhigh" } };
    downgradeThinkingForCompact(openaiBody);
    expect(openaiBody.reasoning_effort).toBe("low");
    expect(openaiBody.reasoning.effort).toBe("low");

    const geminiBody = {
      request: {
        generationConfig: {
          thinkingConfig: { thinkingLevel: "HIGH", thinkingBudget: 8192 },
        },
      },
    };
    downgradeThinkingForCompact(geminiBody);
    expect(geminiBody.request.generationConfig.thinkingConfig.thinkingLevel).toBe("LOW");
    expect(geminiBody.request.generationConfig.thinkingConfig.thinkingBudget).toBe(1024);

    const claudeBody = { thinking: { type: "enabled", budget_tokens: 16000 } };
    downgradeThinkingForCompact(claudeBody);
    expect(claudeBody.thinking.budget_tokens).toBe(1024);
  });
});
