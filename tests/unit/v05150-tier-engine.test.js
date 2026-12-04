import { beforeEach, describe, expect, it } from "vitest";
import {
  getAntigravityEffectiveTier,
  getTierBadgeLabel,
  hasArgonOrG1Pro,
  isArgonOrG1ProKey,
  isDisabledModelKey,
} from "../../src/shared/utils/antigravityTier.js";
import {
  normalizeTier,
  getAntigravityEffectiveTier as oauthGetEffectiveTier,
  hasArgonOrG1Pro as oauthHasArgonOrG1Pro,
} from "../../src/lib/antigravity/antigravityOAuth.js";
import {
  getAntigravityAvailableModelsCache,
  getAntigravityQuotaCache,
  getAntigravityTierCache,
  isAntigravityModelSupported,
  syncAntigravityUsageCache,
} from "../../src/sse/services/antigravityQuota.js";
import {
  clearUnsupportedModelsCache,
  extractModelIdSet,
  isConnectionEligibleForModel,
} from "../../src/sse/services/modelEligibility.js";

function makeGroupAProAccount(id = "ag-pro-a") {
  return {
    id,
    email: "rynle3207@gmail.com",
    provider: "antigravity",
    isActive: true,
    providerSpecificData: {
      tier: "pro",
      subscriptionTier: "pro",
      subscriptionInfo: {
        paidTier: { id: "g1-pro-tier", name: "Google AI Pro" },
        currentTier: { id: "free-tier", name: "Antigravity" },
      },
      quotas: {
        "gemini-4-argon-high": { remainingPercentage: 100 },
        "gemini-4-neon-medium": { remainingPercentage: 100 },
        "gemini-4-carbon-high": { remainingPercentage: 100 },
        "gemini-4-hydrogen-high": { remainingPercentage: 100 },
        "claude-opus-5-5-high": { remainingPercentage: 100 },
        "claude-sonnet-5-5-high": { remainingPercentage: 100 },
        "gemini-3.8-flash-high": { remainingPercentage: 100 },
        gemini_weekly: { remainingPercentage: 100 },
        gemini_session: { remainingPercentage: 100 },
        claude_gpt_weekly: { remainingPercentage: 100 },
        claude_gpt_session: { remainingPercentage: 100 },
      },
      availableModels: [
        "gemini-4-argon-high",
        "gemini-4-neon-medium",
        "gemini-4-carbon-high",
        "gemini-4-hydrogen-high",
        "claude-opus-5-5-high",
        "claude-sonnet-5-5-high",
        "gemini-3.8-flash-high",
      ],
    },
  };
}

function makeGroupBProJiroAccount(id = "ag-jiro-b") {
  return {
    id,
    email: "duongtronghieu16@gmail.com",
    provider: "antigravity",
    isActive: true,
    providerSpecificData: {
      // Stale persisted "pro" strings must be overridden by subscriptionInfo + quotas
      tier: "pro",
      subscriptionTier: "pro",
      subscriptionInfo: {
        paidTier: { id: "g1-pro-tier", name: "Google AI Pro" },
        currentTier: { id: "free-tier", name: "Antigravity" },
      },
      quotas: {
        "gemini-4-hydrogen-high": { remainingPercentage: 100 },
        "gemini-4-hydrogen-low": { remainingPercentage: 100 },
        "claude-opus-4-6-thinking": { remainingPercentage: 100 },
        "claude-sonnet-4-6": { remainingPercentage: 100 },
        "gemini-3.8-flash-high": { remainingPercentage: 100 },
        "gemini-3.1-flash-image": { remainingPercentage: 100 },
        "gpt-oss-120b-medium": { remainingPercentage: 100 },
        gemini_weekly: { remainingPercentage: 100 },
        gemini_session: { remainingPercentage: 100 },
        claude_gpt_weekly: { remainingPercentage: 100 },
        claude_gpt_session: { remainingPercentage: 100 },
      },
      availableModels: [
        "gemini-4-argon-disabled",
        "gemini-4-neon-disabled",
        "gemini-4-carbon-disabled",
        "gemini-4-hydrogen-high",
        "claude-opus-4-6-thinking",
        "claude-sonnet-4-6",
        "gemini-3.8-flash-high",
      ],
    },
  };
}

function makeGroupCPlusAccount(id = "ag-plus-c") {
  return {
    id,
    email: "phamngovankhiem2k5@gmail.com",
    provider: "antigravity",
    isActive: true,
    providerSpecificData: {
      tier: "plus",
      subscriptionTier: "plus",
      subscriptionInfo: {
        paidTier: { id: "g1-plus-tier", name: "Google AI Plus" },
        currentTier: { id: "free-tier", name: "Antigravity" },
      },
      quotas: {
        "gemini-4-hydrogen-high": { remainingPercentage: 100 },
        "claude-opus-4-6-thinking": { remainingPercentage: 100 },
        "claude-sonnet-4-6": { remainingPercentage: 100 },
        "gemini-3.8-flash-high": { remainingPercentage: 100 },
        gemini_weekly: { remainingPercentage: 100 },
        claude_gpt_weekly: { remainingPercentage: 100 },
        claude_gpt_session: { remainingPercentage: 100 },
      },
      availableModels: [
        "gemini-4-argon-disabled",
        "gemini-4-neon-disabled",
        "gemini-4-carbon-disabled",
        "gemini-4-hydrogen-high",
        "claude-opus-4-6-thinking",
        "claude-sonnet-4-6",
        "gemini-3.8-flash-high",
      ],
    },
  };
}

function makeGroupDFreeAccount(id = "ag-free-d") {
  return {
    id,
    email: "phamkhiem310325@gmail.com",
    provider: "antigravity",
    isActive: true,
    providerSpecificData: {
      // Stale persisted "pro_jiro" strings must be overridden by paidTier=free-tier
      tier: "pro_jiro",
      subscriptionTier: "pro_jiro",
      subscriptionInfo: {
        paidTier: { id: "free-tier", name: "Antigravity Starter Quota" },
        currentTier: { id: "free-tier", name: "Antigravity" },
      },
      quotas: {
        gemini_weekly: { remainingPercentage: 100 },
        claude_gpt_weekly: { remainingPercentage: 0 },
        claude_gpt_session: { remainingPercentage: 0 },
      },
      availableModels: [
        "gemini-4-argon-disabled",
        "gemini-4-neon-disabled",
        "gemini-4-carbon-disabled",
        "gemini-4-hydrogen-high",
        "claude-opus-4-6-thinking",
        "claude-sonnet-4-6",
        "gemini-3.8-flash-high",
      ],
    },
  };
}

beforeEach(() => {
  clearUnsupportedModelsCache();
  getAntigravityQuotaCache().clear();
  getAntigravityAvailableModelsCache().clear();
  getAntigravityTierCache().clear();
});

describe("v05150 Antigravity tier classification rules", () => {
  it("never treats -disabled model names as capability evidence", () => {
    expect(isDisabledModelKey("gemini-4-argon-disabled")).toBe(true);
    expect(isDisabledModelKey("gemini-4-neon-disabled")).toBe(true);
    expect(isDisabledModelKey("gemini-4-carbon-disabled")).toBe(true);
    expect(isDisabledModelKey("gemini-4-argon-high")).toBe(false);

    expect(isArgonOrG1ProKey("gemini-4-argon-disabled")).toBe(false);
    expect(isArgonOrG1ProKey("gemini-4-neon-disabled")).toBe(false);
    expect(isArgonOrG1ProKey("gemini-4-carbon-disabled")).toBe(false);
    expect(isArgonOrG1ProKey("gemini-4-argon-high")).toBe(true);
    expect(isArgonOrG1ProKey("gemini-4-neon-medium")).toBe(true);
    expect(isArgonOrG1ProKey("gemini-4-carbon-low")).toBe(true);
    expect(isArgonOrG1ProKey("claude-opus-5-5-high")).toBe(true);
    expect(isArgonOrG1ProKey("claude-sonnet-5-5-medium")).toBe(true);
    expect(isArgonOrG1ProKey("gemini-4-hydrogen-high")).toBe(false);
    expect(isArgonOrG1ProKey("claude-opus-4-6-thinking")).toBe(false);

    const set = extractModelIdSet(
      ["gemini-4-argon-disabled", "gemini-4-hydrogen-high"],
      { excludeDisabled: true }
    );
    expect(set?.has("gemini-4-argon-disabled")).toBe(false);
    expect(set?.has("gemini-4-hydrogen-high")).toBe(true);
  });

  it("classifies Groups A (PRO), B (PRO JIRO), C (PLUS), and D (FREE) accurately", () => {
    const groupA = makeGroupAProAccount();
    const groupB = makeGroupBProJiroAccount();
    const groupC = makeGroupCPlusAccount();
    const groupD = makeGroupDFreeAccount();

    expect(hasArgonOrG1Pro(groupA)).toBe(true);
    expect(getAntigravityEffectiveTier(groupA)).toBe("pro");
    expect(getTierBadgeLabel("pro")).toBe("PRO");

    expect(hasArgonOrG1Pro(groupB)).toBe(false);
    expect(getAntigravityEffectiveTier(groupB)).toBe("pro_jiro");
    expect(getTierBadgeLabel("pro_jiro")).toBe("PRO JIRO");

    expect(getAntigravityEffectiveTier(groupC)).toBe("plus");
    expect(getTierBadgeLabel("plus")).toBe("PLUS");

    expect(hasArgonOrG1Pro(groupD)).toBe(false);
    expect(getAntigravityEffectiveTier(groupD)).toBe("free");
    expect(getTierBadgeLabel("free")).toBe("FREE");
  });

  it("treats missing paidTier in subscriptionInfo as authoritative free", () => {
    const conn = {
      id: "ag-missing-paid",
      providerSpecificData: {
        tier: "pro_jiro",
        subscriptionTier: "pro_jiro",
        subscriptionInfo: {
          currentTier: { id: "free-tier", name: "Antigravity" },
        },
        quotas: {
          gemini_weekly: { remainingPercentage: 100 },
          claude_gpt_session: { remainingPercentage: 0 },
        },
        availableModels: ["gemini-4-argon-disabled", "gemini-4-hydrogen-high"],
      },
    };
    expect(getAntigravityEffectiveTier(conn)).toBe("free");
  });

  it("re-exports unified tier helpers from antigravityOAuth.js", () => {
    const groupB = makeGroupBProJiroAccount();
    const groupD = makeGroupDFreeAccount();

    expect(oauthGetEffectiveTier(groupB)).toBe("pro_jiro");
    expect(oauthGetEffectiveTier(groupD)).toBe("free");
    expect(oauthHasArgonOrG1Pro(groupB)).toBe(false);
    expect(normalizeTier("pro_jiro")).toBe("pro_jiro");
    expect(normalizeTier("g1-plus-tier")).toBe("plus");
    expect(normalizeTier("g1-pro-tier")).toBe("pro");
    expect(normalizeTier("free-tier")).toBe("free");
  });

  it("prefers fresh quotaEntry.quotas over stale persisted quotas on refresh", () => {
    const stalePro = makeGroupAProAccount("ag-downgraded");
    const freshJiroUsage = {
      subscriptionInfo: {
        paidTier: { id: "g1-pro-tier", name: "Google AI Pro" },
      },
      quotas: {
        "gemini-4-hydrogen-high": { remainingPercentage: 100 },
        "claude-opus-4-6-thinking": { remainingPercentage: 100 },
        "claude-sonnet-4-6": { remainingPercentage: 100 },
      },
    };
    expect(getAntigravityEffectiveTier(stalePro, freshJiroUsage)).toBe("pro_jiro");
  });
});

describe("v05150 Antigravity per-account model allocation", () => {
  it("routes Argon/Neon/Carbon and Claude 5.5 strictly to Group A (PRO) accounts", () => {
    const groupA = makeGroupAProAccount();
    const groupB = makeGroupBProJiroAccount();
    const groupC = makeGroupCPlusAccount();
    const groupD = makeGroupDFreeAccount();

    const proOnlyModels = [
      "gemini-4-argon-high",
      "gemini-4-neon-medium",
      "gemini-4-carbon-high",
      "claude-opus-5-5-high",
      "claude-sonnet-5-5-high",
    ];

    for (const model of proOnlyModels) {
      expect(isAntigravityModelSupported(groupA.id, model, groupA), `Group A should support ${model}`).toBe(true);
      expect(isAntigravityModelSupported(groupB.id, model, groupB), `Group B must NOT support ${model}`).toBe(false);
      expect(isAntigravityModelSupported(groupC.id, model, groupC), `Group C must NOT support ${model}`).toBe(false);
      expect(isAntigravityModelSupported(groupD.id, model, groupD), `Group D must NOT support ${model}`).toBe(false);
    }
  });

  it("routes Hydrogen to A/B/C (not FREE) and Claude 4.6 to B/C (not A or FREE)", () => {
    const groupA = makeGroupAProAccount();
    const groupB = makeGroupBProJiroAccount();
    const groupC = makeGroupCPlusAccount();
    const groupD = makeGroupDFreeAccount();

    expect(isAntigravityModelSupported(groupA.id, "gemini-4-hydrogen-high", groupA)).toBe(true);
    expect(isAntigravityModelSupported(groupB.id, "gemini-4-hydrogen-high", groupB)).toBe(true);
    expect(isAntigravityModelSupported(groupC.id, "gemini-4-hydrogen-high", groupC)).toBe(true);
    expect(isAntigravityModelSupported(groupD.id, "gemini-4-hydrogen-high", groupD)).toBe(false);

    expect(isAntigravityModelSupported(groupA.id, "claude-opus-4-6-thinking", groupA)).toBe(false);
    expect(isAntigravityModelSupported(groupB.id, "claude-opus-4-6-thinking", groupB)).toBe(true);
    expect(isAntigravityModelSupported(groupC.id, "claude-opus-4-6-thinking", groupC)).toBe(true);
    expect(isAntigravityModelSupported(groupD.id, "claude-opus-4-6-thinking", groupD)).toBe(false);

    expect(isAntigravityModelSupported(groupA.id, "claude-sonnet-4-6", groupA)).toBe(false);
    expect(isAntigravityModelSupported(groupB.id, "claude-sonnet-4-6", groupB)).toBe(true);
    expect(isAntigravityModelSupported(groupC.id, "claude-sonnet-4-6", groupC)).toBe(true);
    expect(isAntigravityModelSupported(groupD.id, "claude-sonnet-4-6", groupD)).toBe(false);

    // Standard Flash model is allowed across all groups including FREE
    expect(isAntigravityModelSupported(groupD.id, "gemini-3.8-flash-high", groupD)).toBe(true);
  });

  it("strips -disabled entries on syncAntigravityUsageCache and blocks disabled model IDs", () => {
    const groupB = makeGroupBProJiroAccount("ag-sync-b");
    syncAntigravityUsageCache(groupB.id, {
      subscriptionInfo: groupB.providerSpecificData.subscriptionInfo,
      quotas: groupB.providerSpecificData.quotas,
      availableModels: groupB.providerSpecificData.availableModels,
    });

    expect(getAntigravityTierCache().get(groupB.id)).toBe("pro_jiro");
    expect(getAntigravityAvailableModelsCache().get(groupB.id)?.has("gemini-4-argon-disabled")).toBe(false);
    expect(isAntigravityModelSupported(groupB.id, "gemini-4-argon-disabled", groupB)).toBe(false);
    expect(isAntigravityModelSupported(groupB.id, "gemini-4-argon-high", groupB)).toBe(false);
    expect(isAntigravityModelSupported(groupB.id, "gemini-4-hydrogen-high", groupB)).toBe(true);

    const elig = isConnectionEligibleForModel(groupB, "gemini-4-argon-high", {
      providerId: "antigravity",
      isAntigravityModelSupported,
    });
    expect(elig.eligible).toBe(false);
  });
});
