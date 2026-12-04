import { describe, it, expect, vi, beforeEach } from "vitest";

describe("Antigravity Warmup, Proxy Forwarding, SSE Parsing & 403 Visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("parses SSE data frames from generateContent, refreshes expired token proactively, and passes proxyConfig", async () => {
    const proxyAwareFetchMock = vi.fn(async () =>
      new Response(
        'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":"Hi there!"}]}}]}}\n\n',
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      )
    );
    const exchangeRefreshTokenMock = vi.fn(async () => ({
      access_token: "ya29.fresh-token",
      refresh_token: "1//refresh-kept",
      expires_in: 3600,
    }));

    vi.doMock("../../open-sse/utils/proxyFetch.js", () => ({
      proxyAwareFetch: proxyAwareFetchMock,
    }));
    vi.doMock("../../src/lib/antigravity/antigravityOAuth.js", async () => {
      const actual = await vi.importActual("../../src/lib/antigravity/antigravityOAuth.js");
      return {
        ...actual,
        exchangeRefreshToken: exchangeRefreshTokenMock,
      };
    });

    const { warmupAccount } = await import("../../src/lib/antigravity/antigravityWarmup.js");
    const proxyCfg = { connectionProxyEnabled: true, connectionProxyUrl: "http://proxy.local:8181" };
    const result = await warmupAccount(
      {
        id: "conn-1",
        provider: "antigravity",
        accessToken: "ya29.stale-token",
        refreshToken: "1//refresh-kept",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        projectId: "proj-1",
      },
      { proxyConfig: proxyCfg }
    );

    expect(result.ok).toBe(true);
    expect(result.activated).toBe(true);
    expect(result.text).toBe("Hi there!");
    expect(result.newTokens?.accessToken).toBe("ya29.fresh-token");
    expect(exchangeRefreshTokenMock).toHaveBeenCalledWith("1//refresh-kept");
    expect(proxyAwareFetchMock).toHaveBeenCalledTimes(1);
    expect(proxyAwareFetchMock.mock.calls[0][2]).toEqual(proxyCfg);
  });

  it("warms up disabled (isActive: false) accounts in batch route and reports 403 locks clearly", async () => {
    const updateMock = vi.fn(async (id, patch) => ({ id, ...patch }));
    const connections = [
      {
        id: "acc-active-ok",
        provider: "antigravity",
        email: "active@gmail.com",
        isActive: true,
        accessToken: "ya29.ok",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        providerSpecificData: {},
      },
      {
        id: "acc-disabled-403",
        provider: "antigravity",
        email: "locked@gmail.com",
        isActive: false,
        accessToken: "ya29.locked",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        providerSpecificData: { proxyPoolId: "pool-1" },
      },
    ];

    vi.doMock("next/server", () => ({
      NextResponse: {
        json(body, init = {}) {
          return new Response(JSON.stringify(body), {
            status: init.status || 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      },
    }));
    vi.doMock("../../src/models/index.js", () => ({
      getProviderConnections: vi.fn(async () => connections),
      getProviderConnectionById: vi.fn(async (id) => connections.find((c) => c.id === id) || null),
      updateProviderConnection: updateMock,
    }));
    vi.doMock("../../src/lib/network/connectionProxy.js", () => ({
      resolveConnectionProxyConfig: vi.fn(async (psd) =>
        psd?.proxyPoolId ? { connectionProxyEnabled: true, connectionProxyUrl: "http://scrape:8181" } : {}
      ),
    }));
    vi.doMock("../../src/lib/antigravity/accountService.js", () => ({
      warmupAccount: vi.fn(async (conn) => {
        if (conn.id === "acc-disabled-403") {
          return {
            ok: false,
            status: 403,
            model: "gemini-4-hydrogen-low",
            activated: false,
            text: "",
            error: "Warmup failed on gemini-4-hydrogen-low (403): TOS_VIOLATION",
            verification: {
              isVerificationRequired: true,
              status: 403,
              reasonCode: "TOS_VIOLATION",
              displayReason: "Google khóa dịch vụ (403 TOS_VIOLATION) — cần gửi kháng nghị (Appeal).",
              appealUrl: "https://forms.gle/hGzM9MEUv2azZsrb9",
              validationUrl: null,
            },
          };
        }
        return {
          ok: true,
          status: 200,
          model: "gemini-4-hydrogen-low",
          activated: true,
          text: "OK",
        };
      }),
    }));

    const { POST } = await import("../../src/app/api/oauth/antigravity/warmup/route.js");
    const req = new Request("http://localhost/api/oauth/antigravity/warmup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.total).toBe(2);
    expect(data.activatedCount).toBe(1);
    expect(data.locked403Count).toBe(1);
    expect(data.message).toContain("1/2");
    expect(data.message).toContain("1 tài khoản bị khóa 403");
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(updateMock).toHaveBeenCalledWith(
      "acc-disabled-403",
      expect.objectContaining({
        testStatus: "error",
        errorCode: 403,
        providerSpecificData: expect.objectContaining({
          validationBlocked: true,
          isValidationBlocked: true,
          appealUrl: "https://forms.gle/hGzM9MEUv2azZsrb9",
        }),
      })
    );
  });

  it("identifies disabled 403-locked accounts in Quota filter and telemetry helpers", async () => {
    const {
      isAccountLocked403,
      filterConnectionsClientSide,
    } = await import(
      "../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/quotaSummaryUtils.js"
    );
    const { computeFleetTelemetry, getLocked403Details } = await import(
      "../../src/app/(dashboard)/dashboard/quota/components/quotaTelemetry.js"
    );

    const conns = [
      { id: "c-ok", provider: "antigravity", isActive: true, testStatus: "active" },
      {
        id: "c-off-locked",
        provider: "antigravity",
        isActive: false,
        testStatus: "error",
        errorCode: 403,
        providerSpecificData: {
          validationBlocked: true,
          validationReason: "Google khóa dịch vụ (403 TOS_VIOLATION)",
          appealUrl: "https://forms.gle/hGzM9MEUv2azZsrb9",
        },
      },
      { id: "c-off-clean", provider: "antigravity", isActive: false, testStatus: "active" },
    ];

    expect(isAccountLocked403(conns[1])).toBe(true);
    expect(isAccountLocked403(conns[2])).toBe(false);

    const blockedFiltered = filterConnectionsClientSide(conns, {}, {}, { healthFilter: "blocked" });
    expect(blockedFiltered.map((c) => c.id)).toEqual(["c-off-locked"]);

    const telemetry = computeFleetTelemetry(conns, {}, {});
    expect(telemetry.counts.disabled).toBe(2);
    expect(telemetry.counts.blocked).toBe(1);

    const details = getLocked403Details(conns[1]);
    expect(details?.isTos).toBe(true);
    expect(details?.shortLabel).toBe("403 Khóa");
    expect(details?.url).toBe("https://forms.gle/hGzM9MEUv2azZsrb9");
  });
});
