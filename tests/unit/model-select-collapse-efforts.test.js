import { describe, it, expect } from "vitest";
import {
  collapseEffortVariantModels,
  sortThinkingLevels,
  getAntigravitySubGroups,
} from "@/shared/components/model-select/modelTheme";

describe("modelTheme effort-variant collapsing", () => {
  it("collapses Gemini 4 Argon & Carbon effort variants into single base cards", () => {
    const models = [
      { id: "gemini-4-argon", name: "Gemini 4 Argon", value: "ag/gemini-4-argon" },
      { id: "gemini-4-argon-low", name: "Gemini 4 Argon (Low)", value: "ag/gemini-4-argon-low" },
      { id: "gemini-4-argon-medium", name: "Gemini 4 Argon (Medium)", value: "ag/gemini-4-argon-medium" },
      { id: "gemini-4-argon-high", name: "Gemini 4 Argon (High)", value: "ag/gemini-4-argon-high" },
      { id: "gemini-4-argon-extra", name: "Gemini 4 Argon (Extra)", value: "ag/gemini-4-argon-extra" },
      { id: "gemini-4-carbon", name: "Gemini 4 Carbon", value: "ag/gemini-4-carbon" },
      { id: "gemini-4-carbon-xhigh", name: "Gemini 4 Carbon (X-High)", value: "ag/gemini-4-carbon-xhigh" },
      { id: "gemini-4-carbon-extra", name: "Gemini 4 Carbon (Extra)", value: "ag/gemini-4-carbon-extra" },
    ];

    const collapsed = collapseEffortVariantModels(models);
    expect(collapsed).toHaveLength(2);

    const argon = collapsed.find((m) => m.id === "gemini-4-argon");
    expect(argon.variantLevels).toEqual(["low", "medium", "high", "extra"]);
    expect(argon.variantMap.high.value).toBe("ag/gemini-4-argon-high");
    expect(argon.variantMap.extra.value).toBe("ag/gemini-4-argon-extra");

    const carbon = collapsed.find((m) => m.id === "gemini-4-carbon");
    expect(carbon.variantLevels).toEqual(["xhigh", "extra"]);
    expect(carbon.variantMap.xhigh.value).toBe("ag/gemini-4-carbon-xhigh");
  });

  it("collapses XingchiAPI GPT-6.1 Sol 7 cards into 1 card preserving all 6 effort variants", () => {
    const models = [
      { id: "gpt-6.1-sol", name: "GPT-6.1 Sol", value: "xc/gpt-6.1-sol" },
      { id: "gpt-6.1-sol-high", name: "GPT-6.1 Sol (High)", value: "xc/gpt-6.1-sol-high" },
      { id: "gpt-6.1-sol-low", name: "GPT-6.1 Sol (Low)", value: "xc/gpt-6.1-sol-low" },
      { id: "gpt-6.1-sol-max", name: "GPT-6.1 Sol (Max)", value: "xc/gpt-6.1-sol-max" },
      { id: "gpt-6.1-sol-medium", name: "GPT-6.1 Sol (Medium)", value: "xc/gpt-6.1-sol-medium" },
      { id: "gpt-6.1-sol-ultra", name: "GPT-6.1 Sol (Ultra)", value: "xc/gpt-6.1-sol-ultra" },
      { id: "gpt-6.1-sol-xhigh", name: "GPT-6.1 Sol (X-High)", value: "xc/gpt-6.1-sol-xhigh" },
    ];

    const collapsed = collapseEffortVariantModels(models);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].id).toBe("gpt-6.1-sol");
    expect(collapsed[0].variantLevels).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"]);
    expect(collapsed[0].variantMap.ultra.value).toBe("xc/gpt-6.1-sol-ultra");
  });

  it("does not drop orphan effort-named models when base model does not exist", () => {
    const models = [
      { id: "gemini-3-pro-high", name: "Gemini 3 Pro (High)", value: "ag/gemini-3-pro-high" },
      { id: "gemini-3-pro-low", name: "Gemini 3 Pro (Low)", value: "ag/gemini-3-pro-low" },
      { id: "qwen3-max", name: "Qwen3 Max", value: "qw/qwen3-max" },
    ];

    const collapsed = collapseEffortVariantModels(models);
    expect(collapsed).toHaveLength(3);
  });

  it("never falsely collapses non-effort suffixes like -mini, -lite, -flash, -search", () => {
    const models = [
      { id: "gpt-5", name: "GPT-5", value: "oa/gpt-5" },
      { id: "gpt-5-mini", name: "GPT-5 Mini", value: "oa/gpt-5-mini" },
      { id: "gpt-5-nano", name: "GPT-5 Nano", value: "oa/gpt-5-nano" },
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", value: "ag/gemini-2.5-flash" },
      { id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash Lite", value: "ag/gemini-2.5-flash-lite" },
    ];

    const collapsed = collapseEffortVariantModels(models);
    expect(collapsed).toHaveLength(5);
  });

  it("normalizes and sorts thinking levels in canonical ascending order", () => {
    expect(sortThinkingLevels(["ultra", "med", "x-high", "low", "max", "high", "low"])).toEqual([
      "low",
      "medium",
      "high",
      "xhigh",
      "max",
      "ultra",
    ]);
  });

  it("assigns Antigravity subgroups mutually exclusively so claude-opus-5-5-orchestrator is never duplicated", () => {
    const models = [
      { id: "claude-opus-5-5-orchestrator", name: "Orchestrator (Claude Opus 5.5)", value: "ag/claude-opus-5-5-orchestrator" },
      { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", value: "ag/claude-sonnet-4-6" },
      { id: "gemini-4-argon", name: "Gemini 4 Argon", value: "ag/gemini-4-argon" },
    ];

    const subGroups = getAntigravitySubGroups(models);
    const totalRendered = subGroups.reduce((sum, sg) => sum + sg.models.length, 0);
    expect(totalRendered).toBe(3);

    const orch = subGroups.find((sg) => sg.key === "g1pro");
    const claude = subGroups.find((sg) => sg.key === "cl");
    expect(orch.models.map((m) => m.id)).toEqual(["claude-opus-5-5-orchestrator"]);
    expect(claude.models.map((m) => m.id)).toEqual(["claude-sonnet-4-6"]);
  });
});
