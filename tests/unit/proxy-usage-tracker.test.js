import { describe, it, expect } from "vitest";
import {
  getSharedProxyAccountKey,
  buildProxyUsageSummary,
  formatBytesCompact,
} from "@/lib/network/proxyUsageTracker";

describe("Proxy Usage & Shared Quota Tracker", () => {
  it("groups ScrapeOps pools with different sticky_session IDs under the same shared account key", () => {
    const p1 = {
      id: "p1",
      type: "http",
      proxyUrl: "http://scrapeops.country=vn.sticky_session=201:apikey123@residential-proxy.scrapeops.io:8181",
    };
    const p2 = {
      id: "p2",
      type: "http",
      proxyUrl: "http://scrapeops.country=vn.sticky_session=202:apikey123@residential-proxy.scrapeops.io:8181",
    };
    const pOther = {
      id: "p3",
      type: "http",
      proxyUrl: "http://scrapeops.country=vn.sticky_session=203:otherkey@residential-proxy.scrapeops.io:8181",
    };

    expect(getSharedProxyAccountKey(p1)).toBe(getSharedProxyAccountKey(p2));
    expect(getSharedProxyAccountKey(p1)).not.toBe(getSharedProxyAccountKey(pOther));
  });

  it("computes per-pool and shared-group remaining quota accurately", () => {
    const pools = [
      {
        id: "p1",
        name: "ScrapeOps-VN-1",
        type: "http",
        proxyUrl: "http://scrapeops.sticky_session=201:keyA@residential-proxy.scrapeops.io:8181",
        txBytes: 500_000,
        rxBytes: 1_500_000,
        usedBytes: 2_000_000,
        requestCount: 10,
        quotaLimitBytes: 100_000_000,
      },
      {
        id: "p2",
        name: "ScrapeOps-VN-2",
        type: "http",
        proxyUrl: "http://scrapeops.sticky_session=202:keyA@residential-proxy.scrapeops.io:8181",
        txBytes: 1_000_000,
        rxBytes: 7_000_000,
        usedBytes: 8_000_000,
        requestCount: 25,
        quotaLimitBytes: 100_000_000,
      },
    ];
    const connections = [
      { id: "c1", providerSpecificData: { proxyPoolId: "p1" } },
      { id: "c2", providerSpecificData: { proxyPoolId: "p1" } },
      { id: "c3", providerSpecificData: { proxyPoolId: "p2" } },
    ];

    const { enrichedPools, sharedQuotaGroups } = buildProxyUsageSummary(pools, connections);

    expect(sharedQuotaGroups).toHaveLength(1);
    expect(sharedQuotaGroups[0]).toMatchObject({
      poolCount: 2,
      usedBytes: 10_000_000,
      quotaLimitBytes: 100_000_000,
      remainingBytes: 90_000_000,
      remainingPct: 90,
      requestCount: 35,
    });

    expect(enrichedPools[0].boundConnectionCount).toBe(2);
    expect(enrichedPools[0].remainingBytes).toBe(90_000_000);
    expect(enrichedPools[1].sharedQuota.remainingPct).toBe(90);
    expect(formatBytesCompact(98_906_865)).toBe("98.91 MB");
  });
});
