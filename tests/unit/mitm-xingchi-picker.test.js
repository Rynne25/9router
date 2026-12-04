import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useGroupedModels } from "@/shared/components/model-select/useGroupedModels";
import {
  createMappingSyncController,
  isValidSlotAlias,
  mergeSlotMapping,
  putMappings,
} from "@/app/(dashboard)/dashboard/cli-tools/components/mitm-mapping-utils";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function getGroups(overrides = {}) {
  let result;
  function Probe() {
    result = useGroupedModels({
      filteredActiveProviders: [
        { provider: "xingchiapi", isActive: true },
        { provider: "gemini", isActive: true },
      ],
      effectiveConnections: [
        { provider: "xingchiapi", isActive: true },
        { provider: "gemini", isActive: true },
      ],
      modelAliases: {},
      providerNodes: [],
      customModels: [],
      disabledModels: {},
      liveModels: {},
      combos: [{ name: "other-combo" }],
      searchQuery: "",
      addedModelValues: [],
      getCaps: () => ({}),
      providerFilter: "xingchiapi",
      ...overrides,
    });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return result;
}

describe("XingchiAPI single-slot mapping", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("validates slot aliases and rejects prototype-polluting keys", () => {
    expect(isValidSlotAlias("gemini-4-neon-extra")).toBe(true);
    expect(isValidSlotAlias("")).toBe(false);
    expect(isValidSlotAlias("   ")).toBe(false);
    expect(isValidSlotAlias("__proto__")).toBe(false);
    expect(isValidSlotAlias("constructor")).toBe(false);
    expect(isValidSlotAlias("prototype")).toBe(false);

    const saved = { first: "combo" };
    expect(mergeSlotMapping(saved, "__proto__", "xc/gpt-6.1-sol")).toBeNull();
    expect(mergeSlotMapping(saved, "constructor", "xc/gpt-6.1-sol")).toBeNull();
    expect(mergeSlotMapping(saved, "   ", "xc/gpt-6.1-sol")).toBeNull();
    expect(({}).polluted).toBeUndefined();
  });

  it("changes or resets only selected slot without mutating saved mappings", () => {
    const saved = { first: "combo", second: "ag/second", legacy: "keep" };
    expect(mergeSlotMapping(saved, "first", "xc/gpt-6.1-sol-high")).toEqual({
      first: "xc/gpt-6.1-sol-high",
      second: "ag/second",
      legacy: "keep",
    });
    expect(mergeSlotMapping(saved, "second", "")).toEqual({
      first: "combo",
      second: "",
      legacy: "keep",
    });
    expect(saved).toEqual({ first: "combo", second: "ag/second", legacy: "keep" });
  });

  it("shows canonical XingchiAPI targets without other providers or combos", () => {
    const result = getGroups();
    expect(Object.keys(result.filteredGroups)).toEqual(["xingchiapi"]);
    expect(result.visibleModels.map((model) => model.value)).toEqual(
      expect.arrayContaining([
        "xc/gpt-6.1-sol",
        "xc/gpt-6.1-sol-low",
        "xc/gpt-6.1-sol-medium",
        "xc/gpt-6.1-sol-high",
        "xc/gpt-6.1-sol-xhigh",
        "xc/gpt-6.1-sol-max",
        "xc/gpt-6.1-sol-ultra",
      ])
    );
    expect(result.visibleModels).toHaveLength(7);
    expect(result.filteredCombos).toEqual([]);
  });

  it("keeps regular selector unscoped", () => {
    const result = getGroups({ providerFilter: null });
    expect(result.filteredGroups.gemini).toBeDefined();
    expect(result.filteredCombos).toEqual([{ name: "other-combo" }]);
  });

  it("keeps disabled-model and enabled-model filters", () => {
    const result = getGroups({
      disabledModels: { xc: ["gpt-6.1-sol-high"] },
      filteredActiveProviders: [
        {
          provider: "xingchiapi",
          isActive: true,
          providerSpecificData: { enabledModels: ["gpt-6.1-sol-high", "gpt-6.1-sol-low"] },
        },
      ],
    });
    expect(result.visibleModels.map((model) => model.value)).toEqual(["xc/gpt-6.1-sol-low"]);
  });

  it("does not offer inactive XingchiAPI connections", () => {
    const result = getGroups({
      filteredActiveProviders: [],
      effectiveConnections: [{ provider: "xingchiapi", isActive: false }],
    });
    expect(result.visibleModels).toEqual([]);
  });

  it("saves exact merged payload only through alias PUT", async () => {
    let request;
    vi.stubGlobal("fetch", async (url, options) => {
      request = { url, ...options };
      return { ok: true };
    });
    await expect(
      putMappings("antigravity", { slot: "xc/gpt-6.1-sol", other: "combo" })
    ).resolves.toBeUndefined();
    expect(request).toEqual({
      url: "/api/cli-tools/antigravity-mitm/alias",
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: '{"tool":"antigravity","mappings":{"slot":"xc/gpt-6.1-sol","other":"combo"}}',
    });
  });

  it("rejects failed PUT instead of reporting saved", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: "Write failed" }),
    }));
    await expect(putMappings("antigravity", {})).rejects.toThrow("Write failed");
  });

  it("rejects malformed error responses", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: false,
      status: 503,
      json: async () => {
        throw new Error("not JSON");
      },
    }));
    await expect(putMappings("antigravity", {})).rejects.toThrow("503");
  });

  it("rejects network errors", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("Network offline");
    });
    await expect(putMappings("antigravity", {})).rejects.toThrow("Network offline");
  });
});

describe("Mapping sync controller (cold cache, deferred GET, rollback, concurrency)", () => {
  it("blocks writes before deferred GET resolves on cold cache and preserves existing mappings once loaded", async () => {
    const deferredGet = createDeferred();
    const putCalls = [];
    const cacheWrites = [];

    const controller = createMappingSyncController({
      toolId: "antigravity",
      initialMappings: {},
      fetchAliases: () => deferredGet.promise,
      putAliases: async (tool, mappings) => {
        putCalls.push({ tool, mappings });
      },
      setCache: (payload) => cacheWrites.push(payload),
    });

    expect(controller.getState().ready).toBe(false);

    const loadPromise = controller.load();
    const blockedResult = await controller.saveSlot("gemini-4-neon-extra", "xc/gpt-6.1-sol-high", {
      rejectWhilePending: true,
    });
    expect(blockedResult).toBe(false);
    expect(putCalls).toHaveLength(0);
    expect(cacheWrites).toHaveLength(0);

    deferredGet.resolve({
      aliases: {
        "gemini-4-neon-extra": "ag/gemini-4-neon-extra",
        "claude-opus-5-5-medium": "existing-combo",
      },
    });
    await loadPromise;

    expect(controller.getState().ready).toBe(true);
    expect(controller.getState().loadError).toBeNull();

    const saved = await controller.saveSlot("gemini-4-neon-extra", "xc/gpt-6.1-sol-high", {
      rejectWhilePending: true,
    });
    expect(saved).toBe(true);
    expect(putCalls).toEqual([
      {
        tool: "antigravity",
        mappings: {
          "gemini-4-neon-extra": "xc/gpt-6.1-sol-high",
          "claude-opus-5-5-medium": "existing-combo",
        },
      },
    ]);
    expect(cacheWrites).toEqual([
      {
        aliases: {
          "gemini-4-neon-extra": "xc/gpt-6.1-sol-high",
          "claude-opus-5-5-medium": "existing-combo",
        },
      },
    ]);

    const reset = await controller.saveSlot("gemini-4-neon-extra", "", {
      rejectWhilePending: true,
    });
    expect(reset).toBe(true);
    expect(putCalls[1]).toEqual({
      tool: "antigravity",
      mappings: {
        "gemini-4-neon-extra": "",
        "claude-opus-5-5-medium": "existing-combo",
      },
    });
  });

  it("keeps writes locked when GET fails and unlocks after a retry succeeds", async () => {
    let attempt = 0;
    const putCalls = [];

    const controller = createMappingSyncController({
      toolId: "antigravity",
      initialMappings: {},
      fetchAliases: async () => {
        attempt += 1;
        if (attempt === 1) throw new Error("HTTP 500");
        return { aliases: { "gemini-4-neon-extra": "ag/gemini-4-neon-extra" } };
      },
      putAliases: async (tool, mappings) => {
        putCalls.push({ tool, mappings });
      },
      setCache: () => {},
    });

    await controller.load();
    expect(controller.getState().ready).toBe(false);
    expect(controller.getState().loadError).toContain("HTTP 500");

    const blocked = await controller.saveSlot("gemini-4-neon-extra", "xc/gpt-6.1-sol");
    expect(blocked).toBe(false);
    expect(putCalls).toHaveLength(0);

    await controller.load({ force: true });
    expect(controller.getState().ready).toBe(true);
    expect(controller.getState().loadError).toBeNull();
  });

  it("rolls back UI mappings and avoids updating cache when PUT fails", async () => {
    const cacheWrites = [];
    const notices = [];

    const controller = createMappingSyncController({
      toolId: "antigravity",
      initialMappings: {},
      fetchAliases: async () => ({
        aliases: { "gemini-4-neon-extra": "ag/gemini-4-neon-extra", other: "keep" },
      }),
      putAliases: async () => {
        throw new Error("DB locked");
      },
      setCache: (payload) => cacheWrites.push(payload),
      onSavedNotice: () => notices.push("saved"),
    });

    await controller.load();
    const ok = await controller.saveSlot("gemini-4-neon-extra", "xc/gpt-6.1-sol-ultra");
    expect(ok).toBe(false);
    expect(cacheWrites).toHaveLength(0);
    expect(notices).toHaveLength(0);
    expect(controller.getState().mappings).toEqual({
      "gemini-4-neon-extra": "ag/gemini-4-neon-extra",
      other: "keep",
    });
    expect(controller.getState().savedMappings).toEqual({
      "gemini-4-neon-extra": "ag/gemini-4-neon-extra",
      other: "keep",
    });
    expect(controller.getState().saveError).toBe("DB locked");
  });

  it("keeps pre-backfill server state as confirmed if initial backfill PUT fails", async () => {
    const serverAliases = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`slot-${i}`, `ag/slot-${i}`])
    );
    const defaultModels = [
      ...Array.from({ length: 20 }, (_, i) => ({ alias: `slot-${i}` })),
      { alias: "new-missing-slot" },
    ];

    const controller = createMappingSyncController({
      toolId: "antigravity",
      initialMappings: {},
      fetchAliases: async () => ({ aliases: serverAliases }),
      putAliases: async () => {
        throw new Error("Backfill write failed");
      },
      setCache: () => {},
    });

    await controller.load({ allowBackfill: true, defaultModels });
    await controller.flush();

    expect(controller.getState().ready).toBe(true);
    expect(controller.getState().savedMappings["new-missing-slot"]).toBeUndefined();
    expect(controller.getState().mappings["new-missing-slot"]).toBeUndefined();
    expect(controller.getState().saveError).toBe("Backfill write failed");
  });

  it("rejects overlapping quick-picker writes while a save is pending and prevents older failures from clobbering newer saves", async () => {
    const firstPut = createDeferred();
    const secondPut = createDeferred();
    let putIndex = 0;

    const controller = createMappingSyncController({
      toolId: "antigravity",
      initialMappings: {},
      fetchAliases: async () => ({ aliases: { a: "old-a", b: "old-b" } }),
      putAliases: async () => {
        putIndex += 1;
        if (putIndex === 1) return firstPut.promise;
        return secondPut.promise;
      },
      setCache: () => {},
    });

    await controller.load();

    const save1 = controller.saveSlot("a", "xc/gpt-6.1-sol-low");
    const blockedQuickSave = await controller.saveSlot("a", "xc/gpt-6.1-sol-max", {
      rejectWhilePending: true,
    });
    expect(blockedQuickSave).toBe(false);

    const save2 = controller.saveMappings({ a: "xc/gpt-6.1-sol-low", b: "xc/gpt-6.1-sol-high" });

    firstPut.reject(new Error("transient blip"));
    await save1;
    secondPut.resolve();
    expect(await save2).toBe(true);

    expect(controller.getState().savedMappings).toEqual({
      a: "xc/gpt-6.1-sol-low",
      b: "xc/gpt-6.1-sol-high",
    });
    expect(controller.getState().mappings).toEqual({
      a: "xc/gpt-6.1-sol-low",
      b: "xc/gpt-6.1-sol-high",
    });
    expect(controller.getState().saveError).toBeNull();
  });
});

describe("MITM mapping UI", () => {
  it("keeps the standard selector without the redundant XingchiAPI picker", () => {
    const cardSrc = fs.readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/cli-tools/components/MitmToolCard.js", import.meta.url),
      "utf-8"
    );
    expect(cardSrc).not.toContain("XingchiModelPicker");
    expect(cardSrc).not.toContain("saveXingchiSlot");
    expect(cardSrc).toContain("createMappingSyncController");
    expect(cardSrc).toContain("<ModelSelectModal");
    expect(cardSrc).toContain("onSelect={handleModelSelect}");
    expect(cardSrc).toContain("mappingController.saveSlot(alias, targetValue)");
  });
});

