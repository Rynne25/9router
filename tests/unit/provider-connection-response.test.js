import { describe, it, expect } from "vitest";
import { toProviderConnectionResponse } from "../../src/lib/providerConnectionResponse.js";

describe("toProviderConnectionResponse optimization & sanitization", () => {
  it("strips credentials, drops expired modelLock_* keys, keeps active locks, compacts subscriptionInfo, and truncates huge lastError", () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const futureIso = new Date(Date.now() + 300_000).toISOString();
    const hugeError = "E".repeat(1200);

    const raw = {
      id: "conn-1",
      provider: "antigravity",
      apiKey: "secret-key",
      accessToken: "secret-access",
      refreshToken: "secret-refresh",
      idToken: "secret-id",
      modelLock_old_1: pastIso,
      modelLock_old_2: "invalid-date",
      modelLock_active: futureIso,
      lastError: hugeError,
      providerSpecificData: {
        subscriptionInfo: {
          currentTier: {
            id: "free-tier",
            name: "Antigravity",
            description: "Verbose marketing description",
            privacyNotice: { showNotice: true, noticeText: "Huge privacy policy text..." },
          },
          allowedTiers: [
            {
              id: "g1-pro-tier",
              name: "Google AI Pro",
              isDefault: true,
              description: "Verbose allowed tier description",
              privacyNotice: { showNotice: true, noticeText: "Repeated huge text..." },
            },
          ],
          ineligibleTiers: [
            {
              reasonCode: "INELIGIBLE_ACCOUNT",
              reasonMessage: "Not eligible",
              tier: {
                id: "ultra-tier",
                name: "Ultra",
                description: "Ultra desc",
                privacyNotice: { noticeText: "More repeated text" },
              },
            },
          ],
          cloudaicompanionProject: "proj-123",
        },
      },
    };

    const res = toProviderConnectionResponse(raw);

    // Credentials removed
    expect(res.apiKey).toBeUndefined();
    expect(res.accessToken).toBeUndefined();
    expect(res.refreshToken).toBeUndefined();
    expect(res.idToken).toBeUndefined();

    // Expired modelLock_* dropped, active preserved
    expect(res.modelLock_old_1).toBeUndefined();
    expect(res.modelLock_old_2).toBeUndefined();
    expect(res.modelLock_active).toBe(futureIso);

    // Huge lastError truncated cleanly
    expect(res.lastError.length).toBe(601);
    expect(res.lastError.endsWith("…")).toBe(true);

    // subscriptionInfo compacted without losing tier metadata
    const sub = res.providerSpecificData.subscriptionInfo;
    expect(sub.currentTier).toEqual({ id: "free-tier", name: "Antigravity" });
    expect(sub.allowedTiers[0]).toEqual({ id: "g1-pro-tier", name: "Google AI Pro", isDefault: true });
    expect(sub.ineligibleTiers[0].tier).toEqual({ id: "ultra-tier", name: "Ultra" });
    expect(sub.cloudaicompanionProject).toBe("proj-123");
  });

  it("exports pruneUsageHistory and cleanupProviderConnections from localDb and db repos", async () => {
    const usageRepo = await import("../../src/lib/db/repos/usageRepo.js");
    const connectionsRepo = await import("../../src/lib/db/repos/connectionsRepo.js");
    expect(typeof usageRepo.pruneUsageHistory).toBe("function");
    expect(typeof connectionsRepo.cleanupProviderConnections).toBe("function");
  });
});
