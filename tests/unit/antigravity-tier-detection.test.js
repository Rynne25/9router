import { describe, it, expect } from "vitest";
import {
  hasArgonOrG1Pro,
  getAntigravityEffectiveTier,
  getTierBadgeLabel,
  isArgonOrG1ProKey,
} from "../../src/shared/utils/antigravityTier.js";
import { getRemainingPercentage } from "../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils.js";

describe("Antigravity Tier Detection & Quota Logic", () => {
  it("correctly identifies regular PRO accounts with Argon / G1 Pro models", () => {
    const connWithArgon = {
      provider: "antigravity",
      tier: "pro",
      providerSpecificData: {
        subscriptionTier: "pro",
        quotas: {
          "gemini-3.8-flash-high": { used: 0, total: 1000 },
          "gemini-4-argon-high": { used: 100, total: 1000 },
          "gemini-pro-orchestrator-g1-pro": { used: 50, total: 1000 },
        },
      },
    };

    expect(hasArgonOrG1Pro(connWithArgon)).toBe(true);
    expect(getAntigravityEffectiveTier(connWithArgon)).toBe("pro");
    expect(getTierBadgeLabel(getAntigravityEffectiveTier(connWithArgon))).toBe("PRO");
  });

  it("correctly identifies PRO JIRO accounts without Argon / G1 Pro models", () => {
    const connWithoutArgon = {
      provider: "antigravity",
      tier: "pro",
      providerSpecificData: {
        subscriptionTier: "pro",
        quotas: {
          "gemini-3.8-flash-high": { used: 0, total: 1000 },
          "gemini-3.8-flash-low": { used: 0, total: 1000 },
          "claude-sonnet-4-6": { used: 0, total: 1000 },
          "claude-opus-4-6-thinking": { used: 0, total: 1000 },
        },
      },
    };

    expect(hasArgonOrG1Pro(connWithoutArgon)).toBe(false);
    expect(getAntigravityEffectiveTier(connWithoutArgon)).toBe("pro_jiro");
    expect(getTierBadgeLabel(getAntigravityEffectiveTier(connWithoutArgon))).toBe("PRO JIRO");
  });

  it("correctly handles array-based quotas format", () => {
    const connWithArrayQuotas = {
      provider: "antigravity",
      tier: "pro",
      providerSpecificData: {
        subscriptionTier: "pro",
        quotas: [
          { modelKey: "gemini-3.8-flash-high", used: 0, total: 1000 },
          { name: "Gemini 4 Argon High", used: 10, total: 1000 },
        ],
      },
    };
    expect(hasArgonOrG1Pro(connWithArrayQuotas)).toBe(true);
    expect(getAntigravityEffectiveTier(connWithArrayQuotas)).toBe("pro");
  });

  it("detects Argon / G1 Pro from quotaEntry passed into getAntigravityEffectiveTier", () => {
    const conn = {
      provider: "antigravity",
      tier: "pro",
      providerSpecificData: { subscriptionTier: "pro" },
    };
    const quotaEntryWithG1Pro = {
      quotas: [
        { modelKey: "gemini-pro-orchestrator-g1-pro", name: "G1 Pro", used: 0, total: 1000 },
      ],
    };
    expect(getAntigravityEffectiveTier(conn, quotaEntryWithG1Pro)).toBe("pro");
  });

  it("handles case variations such as PRO JIRO, pro-jiro, and pro_jiro", () => {
    expect(getAntigravityEffectiveTier({ tier: "pro_jiro" })).toBe("pro_jiro");
    expect(getAntigravityEffectiveTier({ tier: "PRO JIRO" })).toBe("pro_jiro");
    expect(getAntigravityEffectiveTier({ tier: "pro-jiro" })).toBe("pro_jiro");
  });

  it("correctly handles FREE, ULTRA, and ENTERPRISE tiers", () => {
    const freeConn = {
      provider: "antigravity",
      tier: "free",
      providerSpecificData: { subscriptionTier: "free" },
    };
    const ultraConn = {
      provider: "antigravity",
      tier: "ultra",
      providerSpecificData: { subscriptionTier: "ultra" },
    };
    const enterpriseConn = {
      provider: "antigravity",
      tier: "enterprise",
      providerSpecificData: { subscriptionTier: "enterprise" },
    };

    expect(getAntigravityEffectiveTier(freeConn)).toBe("free");
    expect(getTierBadgeLabel(getAntigravityEffectiveTier(freeConn))).toBe("FREE");

    expect(getAntigravityEffectiveTier(ultraConn)).toBe("ultra");
    expect(getTierBadgeLabel(getAntigravityEffectiveTier(ultraConn))).toBe("ULTRA");

    expect(getAntigravityEffectiveTier(enterpriseConn)).toBe("enterprise");
    expect(getTierBadgeLabel(getAntigravityEffectiveTier(enterpriseConn))).toBe("ENTERPRISE");
  });

  it("evaluates quota percentage correctly: not depleted if at least one model is available", () => {
    // Model 1: Claude is exhausted (0% remaining)
    const claudeQuota = { used: 1000, total: 1000 };
    expect(getRemainingPercentage(claudeQuota)).toBe(0);

    // Model 2: Gemini has 95% remaining
    const geminiQuota = { used: 50, total: 1000 };
    expect(getRemainingPercentage(geminiQuota)).toBe(95);

    // Account with both quotas
    const quotas = [claudeQuota, geminiQuota];
    const DEPLETED_QUOTA_THRESHOLD = 5;

    // isConnectionFullyDepleted condition
    const isFullyDepleted = quotas.every(
      (q) => getRemainingPercentage(q) <= DEPLETED_QUOTA_THRESHOLD
    );
    expect(isFullyDepleted).toBe(false);

    // hasAvailableQuota condition
    const hasAvailable = quotas.some(
      (q) => getRemainingPercentage(q) > DEPLETED_QUOTA_THRESHOLD
    );
    expect(hasAvailable).toBe(true);
  });
});
