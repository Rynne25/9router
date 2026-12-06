import crypto from "node:crypto";

const SEVERITY_RANK = { ok: 0, warning: 1, critical: 2 };

export function compareSeverity(a, b) {
  return (SEVERITY_RANK[a] || 0) - (SEVERITY_RANK[b] || 0);
}

/**
 * Deterministic 0-token anomaly detector across all 4 telemetry layers.
 * Produces structured findings + stable signature hash for deduplication & cooldown.
 */
export function detectAnomalies(snapshot) {
  const findings = [];

  // Layer 1: Console Logs
  if (snapshot?.console?.enabled) {
    const errCount = Number(snapshot.console.errorCount || 0);
    const warnCount = Number(snapshot.console.warnCount || 0);
    const topRepeats = snapshot.console.repeatedPatterns || [];
    const sampleErrors = (snapshot.console.recentErrors || [])
      .slice(-4)
      .map((e) => `[${e.level}] ${e.message}`);

    if (errCount >= 5) {
      findings.push({
        code: "CONSOLE_ERROR_BURST",
        scope: "console",
        layer: "console",
        severity: errCount >= 15 ? "critical" : "warning",
        title: `Console phát sinh ${errCount} lỗi trong 15 phút gần đây`,
        detail:
          topRepeats.length > 0
            ? `Mẫu lỗi lặp nhiều nhất (${topRepeats[0].count}x): ${topRepeats[0].pattern}`
            : `Phát hiện ${errCount} log mức error và ${warnCount} mức warn trong buffer server.`,
        evidence: sampleErrors,
        route: "/dashboard/console-log",
        suggestedAction: "Mở trang Console để xem stack trace đầy đủ và xác định module phát sinh lỗi.",
      });
    } else if (errCount >= 1) {
      findings.push({
        code: "CONSOLE_ERRORS_PRESENT",
        scope: "console",
        layer: "console",
        severity: "warning",
        title: `Console ghi nhận ${errCount} lỗi gần đây`,
        detail: sampleErrors[0] || `Có ${errCount} dòng error trong 15 phút qua.`,
        evidence: sampleErrors,
        route: "/dashboard/console-log",
        suggestedAction: "Kiểm tra dòng log lỗi mới nhất trên trang Console để tránh lỗi âm ỉ.",
      });
    }
  }

  // Layer 2: Request & Error Telemetry
  if (snapshot?.requests?.enabled) {
    const req = snapshot.requests;
    const total5xx = Number(req.count5xx || 0) + Number(req.upstream5xxCount || 0);
    const total429 = Number(req.count429 || 0) + Number(req.upstream429Count || 0);
    const errorRatePct = Number(req.errorRatePct || 0);
    const p95 = Number(req.p95LatencyMs || 0);
    const failedEvidence = [
      ...(req.failedSamples || []).slice(0, 3).map((s) => `${s.provider}/${s.model} -> HTTP ${s.status} ${s.error || ""}`.trim()),
      ...(req.recentErrorEvents || []).slice(0, 3).map((e) => `${e.provider}/${e.model} -> HTTP ${e.status} (${e.reason}) ${e.message || ""}`.trim()),
    ].slice(0, 5);

    if (total5xx >= 3 || (req.totalRequests >= 5 && errorRatePct >= 35)) {
      findings.push({
        code: "HTTP_5XX_OR_ERROR_SPIKE",
        scope: "requests",
        layer: "requests",
        severity: total5xx >= 8 || errorRatePct >= 60 ? "critical" : "warning",
        title: `Tỉ lệ lỗi API tăng cao (${total5xx} lỗi 5xx, ${errorRatePct}% thất bại)`,
        detail: `Trong 15 phút có ${req.totalRequests} request (${req.count5xx} lỗi 5xx, ${req.count4xx} lỗi 4xx, ${req.upstreamEventTotal} sự kiện lỗi upstream).`,
        evidence: failedEvidence,
        route: "/dashboard/usage",
        suggestedAction: "Kiểm tra trang Thống kê & chi tiết request lỗi để xem provider nào đang trả 5xx hoặc timeout.",
      });
    }

    if (total429 >= 3) {
      const top429 = (req.errorSummary || []).find(
        (r) => String(r.reason || "").toUpperCase().includes("RATE") || String(r.reason || "").toUpperCase().includes("QUOTA")
      );
      findings.push({
        code: "RATE_LIMIT_STORM",
        scope: top429?.provider || "requests",
        layer: "requests",
        severity: total429 >= 10 ? "critical" : "warning",
        title: `Bão giới hạn tốc độ / hết quota (${total429} lần 429)`,
        detail: top429
          ? `${top429.provider}/${top429.model} gặp ${top429.reason} (${top429.count} lần trong 15 phút).`
          : `Phát hiện ${total429} phản hồi 429/Quota từ upstream trong 15 phút qua.`,
        evidence: failedEvidence,
        route: "/dashboard/quota",
        suggestedAction: "Mở Bảng Quota hoặc Combos để bật fallback sang provider/account khác còn hạn mức.",
      });
    }

    if (req.slowCount >= 3 || p95 >= 25000) {
      findings.push({
        code: "LATENCY_SPIKE",
        scope: "latency",
        layer: "requests",
        severity: p95 >= 45000 ? "critical" : "warning",
        title: `Độ trễ phản hồi tăng mạnh (p95: ${(p95 / 1000).toFixed(1)}s)`,
        detail: `Trung bình ${(req.avgLatencyMs / 1000).toFixed(1)}s, có ${req.slowCount} request vượt 15s trong 15 phút qua.`,
        evidence: failedEvidence,
        route: "/dashboard/usage",
        suggestedAction: "Kiểm tra mạng/Proxy Pool hoặc model đang bị nghẽn upstream.",
      });
    }
  }

  // Layer 3: Providers & Accounts
  if (snapshot?.providers?.enabled) {
    const prov = snapshot.providers;

    for (const down of prov.fullyDownProviders || []) {
      findings.push({
        code: "PROVIDER_ALL_DOWN",
        scope: down.provider,
        layer: "providers",
        severity: "critical",
        title: `Provider ${down.provider} mất toàn bộ tài khoản khả dụng`,
        detail: `${down.active} tài khoản đang bật đều lỗi (${down.errored}) hoặc bị giới hạn (${down.rateLimited}).`,
        evidence: (prov.brokenAccounts || [])
          .filter((a) => a.provider === down.provider)
          .slice(0, 3)
          .map((a) => `${a.name}: ${a.testStatus} (${a.errorCode || "err"}) ${a.lastError || ""}`.trim()),
        route: "/dashboard/providers",
        suggestedAction: `Mở trang Nhà cung cấp kiểm tra lại kết nối / đăng nhập lại tài khoản ${down.provider}.`,
      });
    }

    if ((prov.expiredTokens || []).length > 0) {
      findings.push({
        code: "ACCOUNT_TOKEN_EXPIRED",
        scope: prov.expiredTokens.map((a) => a.provider).sort().join(","),
        layer: "providers",
        severity: "warning",
        title: `${prov.expiredTokens.length} tài khoản OAuth đã hết hạn token`,
        detail: prov.expiredTokens.slice(0, 4).map((a) => `${a.provider}/${a.name}`).join(", "),
        evidence: prov.expiredTokens.slice(0, 4).map((a) => `${a.provider}/${a.name} hết hạn lúc ${a.expiresAt}`),
        route: "/dashboard/providers",
        suggestedAction: "Đăng nhập lại (Re-auth) các tài khoản OAuth hết hạn không có refresh token.",
      });
    }

    const partialBroken = (prov.brokenAccounts || []).filter(
      (a) => !(prov.fullyDownProviders || []).some((d) => d.provider === a.provider)
    );
    if (partialBroken.length > 0) {
      findings.push({
        code: "ACCOUNT_ERRORS",
        scope: partialBroken.map((a) => a.provider).sort().join(","),
        layer: "providers",
        severity: "warning",
        title: `${partialBroken.length} tài khoản provider đang báo lỗi`,
        detail: partialBroken.slice(0, 3).map((a) => `${a.provider}/${a.name} (${a.errorCode || a.testStatus})`).join("; "),
        evidence: partialBroken.slice(0, 4).map((a) => `${a.provider}/${a.name}: ${a.lastError || a.testStatus}`),
        route: "/dashboard/providers",
        suggestedAction: "Vào trang Nhà cung cấp để kiểm tra kết nối hoặc tạm vô hiệu hóa tài khoản lỗi.",
      });
    }
  }

  // Layer 4: Sidecars & Runtime
  if (snapshot?.sidecars?.enabled) {
    const sc = snapshot.sidecars;

    if (sc.headroom?.configured && !sc.headroom?.running) {
      findings.push({
        code: "SIDECAR_HEADROOM_DOWN",
        scope: "headroom",
        layer: "sidecars",
        severity: "warning",
        title: "Headroom nén ngữ cảnh đang tắt (dù đã bật cấu hình)",
        detail: `Không kết nối được Headroom tại ${sc.headroom.url}${sc.headroom.error ? `: ${sc.headroom.error}` : ""}.`,
        evidence: [`headroomEnabled=true, url=${sc.headroom.url}, running=false`],
        route: "/dashboard/token-saver",
        suggestedAction: "Vào trang Tiết kiệm Token để khởi động lại dịch vụ Headroom.",
      });
    }

    if (sc.pxpipe?.enabled && !sc.pxpipe?.running) {
      findings.push({
        code: "SIDECAR_PXPIPE_DOWN",
        scope: "pxpipe",
        layer: "sidecars",
        severity: "warning",
        title: "PXPIPE đang tắt (dù đã bật cấu hình)",
        detail: "Dịch vụ nén PXPIPE hiện không phản hồi.",
        evidence: ["pxpipeEnabled=true, running=false"],
        route: "/dashboard/pxpipe",
        suggestedAction: "Vào trang PXPIPE kiểm tra log và khởi động lại sidecar.",
      });
    }

    if (sc.tunnel?.configured && !sc.tunnel?.running) {
      findings.push({
        code: "SIDECAR_TUNNEL_DOWN",
        scope: "tunnel",
        layer: "sidecars",
        severity: "warning",
        title: "Cloudflare Tunnel đang mất kết nối",
        detail: sc.tunnel.error || "Tunnel được bật trong cài đặt nhưng không có phiên chạy.",
        evidence: [`tunnelEnabled=true, running=false`],
        route: "/dashboard/endpoint",
        suggestedAction: "Mở trang Endpoint & Key kiểm tra lại kết nối Tunnel.",
      });
    }

    if (sc.aistudio2api && sc.aistudio2api.installed && !sc.aistudio2api.running) {
      findings.push({
        code: "SIDECAR_AISTUDIO2API_DOWN",
        scope: "aistudio2api",
        layer: "sidecars",
        severity: "warning",
        title: "AIStudio2API cục bộ đang offline",
        detail: `Dịch vụ AIStudio2API tại ${sc.aistudio2api.origin} không phản hồi. Watchdog sẽ tự chuyển sang chế độ dự phòng.`,
        evidence: [`origin=${sc.aistudio2api.origin}, running=false`],
        route: "/dashboard/providers/aistudio2api",
        suggestedAction: "Mở trang AIStudio2API để khởi động lại dịch vụ và kiểm tra cookie/phiên trình duyệt.",
      });
    }

    if (sc.runtime?.rssMB >= 1400 || sc.runtime?.heapUsedMB >= 950) {
      findings.push({
        code: "HIGH_MEMORY",
        scope: "runtime",
        layer: "sidecars",
        severity: sc.runtime.rssMB >= 2200 ? "critical" : "warning",
        title: `RAM tiến trình 9Router đang cao (${sc.runtime.rssMB} MB RSS / ${sc.runtime.heapUsedMB} MB Heap)`,
        detail: `Uptime: ${Math.round((sc.runtime.uptimeSec || 0) / 60)} phút. Cần theo dõi dấu hiệu rò rỉ bộ nhớ.`,
        evidence: [`rssMB=${sc.runtime.rssMB}, heapUsedMB=${sc.runtime.heapUsedMB}, heapTotalMB=${sc.runtime.heapTotalMB}`],
        route: "/dashboard/console-log",
        suggestedAction: "Kiểm tra số request đang treo hoặc cân nhắc khởi động lại dịch vụ 9Router nếu RAM tiếp tục tăng.",
      });
    }
  }

  // Compute overall severity and deterministic dedup signature
  let severity = "ok";
  for (const f of findings) {
    if (compareSeverity(f.severity, severity) > 0) severity = f.severity;
  }

  const signatureSource =
    findings.length === 0
      ? "healthy"
      : findings
          .map((f) => `${f.code}:${f.scope}`)
          .sort()
          .join("|");
  const signature = crypto.createHash("sha256").update(signatureSource).digest("hex").slice(0, 16);

  const metrics = {
    consoleErrors: snapshot?.console?.enabled ? Number(snapshot.console.errorCount || 0) : 0,
    consoleWarns: snapshot?.console?.enabled ? Number(snapshot.console.warnCount || 0) : 0,
    recentRequests: snapshot?.requests?.enabled ? Number(snapshot.requests.totalRequests || 0) : 0,
    errorRatePct: snapshot?.requests?.enabled ? Number(snapshot.requests.errorRatePct || 0) : 0,
    count5xx: snapshot?.requests?.enabled ? Number(snapshot.requests.count5xx || 0) : 0,
    count429: snapshot?.requests?.enabled ? Number(snapshot.requests.count429 || 0) : 0,
    p95LatencyMs: snapshot?.requests?.enabled ? Number(snapshot.requests.p95LatencyMs || 0) : 0,
    brokenAccounts: snapshot?.providers?.enabled ? Number((snapshot.providers.brokenAccounts || []).length) : 0,
    fullyDownProviders: snapshot?.providers?.enabled ? Number((snapshot.providers.fullyDownProviders || []).length) : 0,
    aistudio2apiOnline: Boolean(snapshot?.sidecars?.aistudio2api?.running),
    mitmRunning: Boolean(snapshot?.sidecars?.mitm?.running),
    headroomRunning: Boolean(snapshot?.sidecars?.headroom?.running),
    rssMB: Number(snapshot?.sidecars?.runtime?.rssMB || 0),
    findingCount: findings.length,
  };

  return {
    severity,
    signature,
    signatureSource,
    findings,
    metrics,
  };
}

/**
 * Rule-based Vietnamese fallback report when AIStudio2API and optional fallback model are unavailable.
 */
export function buildRuleBasedReport(snapshot, detection, { trigger = "manual", fallbackReason = null } = {}) {
  const { severity, signature, findings, metrics } = detection;

  if (findings.length === 0) {
    return {
      trigger,
      severity: "ok",
      status: "resolved",
      signature,
      engine: "rule-based",
      modelUsed: "local-rules",
      title: "Hệ thống 9Router đang hoạt động ổn định",
      summary:
        "Không phát hiện lỗi nghiêm trọng trên cả 4 lớp (Console, Request API, Tài khoản Provider, và Sidecar)." +
        (fallbackReason ? ` (Phân tích bằng bộ quy tắc cục bộ do: ${fallbackReason})` : ""),
      issues: [],
      metrics,
      snapshot,
    };
  }

  const criticals = findings.filter((f) => f.severity === "critical");
  const warnings = findings.filter((f) => f.severity === "warning");
  const title =
    criticals.length > 0
      ? `Phát hiện ${criticals.length} sự cố nghiêm trọng và ${warnings.length} cảnh báo`
      : `Phát hiện ${warnings.length} cảnh báo cần lưu ý trên 9Router`;

  const summaryParts = findings.slice(0, 4).map((f, idx) => `${idx + 1}. ${f.title}`);
  const summary =
    summaryParts.join(" · ") +
    (fallbackReason ? ` — [Chế độ dự phòng cục bộ: ${fallbackReason}]` : "");

  return {
    trigger,
    severity,
    status: "open",
    signature,
    engine: "rule-based",
    modelUsed: "local-rules",
    title,
    summary,
    issues: findings.map((f) => ({
      severity: f.severity,
      layer: f.layer,
      title: f.title,
      rootCause: f.detail,
      evidence: f.evidence || [],
      suggestedFix: f.suggestedAction,
      route: f.route || "/dashboard",
    })),
    metrics,
    snapshot,
  };
}
