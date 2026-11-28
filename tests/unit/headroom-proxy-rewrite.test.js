import { describe, it, expect } from "vitest";
import { rewriteDashboardHtml, DASHBOARD_PREFIX } from "@/lib/headroom/proxyRewrite";

describe("Headroom proxy HTML rewriting", () => {
  it("rewrites script, link, and anchor attributes on /dashboard", () => {
    const originalHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <script src="/dashboard/static/tailwind.min.js"></script>
          <script src="/dashboard/static/alpine.min.js"></script>
          <link rel="stylesheet" href="/dashboard/static/styles.css" />
        </head>
        <body>
          <a href="/dashboard/settings">Settings</a>
          <a href="https://headroomlabs.ai" target="_blank">Home</a>
          <a href="//external.cdn/file.js">CDN</a>
        </body>
      </html>
    `;

    const rewritten = rewriteDashboardHtml(originalHtml);

    expect(rewritten).toContain(`src="${DASHBOARD_PREFIX}/dashboard/static/tailwind.min.js"`);
    expect(rewritten).toContain(`src="${DASHBOARD_PREFIX}/dashboard/static/alpine.min.js"`);
    expect(rewritten).toContain(`href="${DASHBOARD_PREFIX}/dashboard/static/styles.css"`);
    expect(rewritten).toContain(`href="${DASHBOARD_PREFIX}/dashboard/settings"`);
    // External and protocol-relative URLs must remain unchanged
    expect(rewritten).toContain('href="https://headroomlabs.ai"');
    expect(rewritten).toContain('href="//external.cdn/file.js"');
  });

  it("rewrites client-side fetch, EventSource, and window.location calls", () => {
    const originalHtml = `
      <script>
        fetch('/stats-lifetime').then(r => r.json());
        fetch("/stats-history?range=1h").then(r => r.json());
        fetch(\`/settings/apply\`, { method: 'POST' });
        const es = new EventSource('/transformations/feed');
        window.location = '/dashboard';
        window.location.href = "/dashboard/settings";
      </script>
    `;

    const rewritten = rewriteDashboardHtml(originalHtml);

    expect(rewritten).toContain(`fetch('${DASHBOARD_PREFIX}/stats-lifetime')`);
    expect(rewritten).toContain(`fetch("${DASHBOARD_PREFIX}/stats-history?range=1h")`);
    expect(rewritten).toContain(`fetch(\`${DASHBOARD_PREFIX}/settings/apply\``);
    expect(rewritten).toContain(`new EventSource('${DASHBOARD_PREFIX}/transformations/feed')`);
    expect(rewritten).toContain(`window.location = '${DASHBOARD_PREFIX}/dashboard'`);
    expect(rewritten).toContain(`window.location.href = "${DASHBOARD_PREFIX}/dashboard/settings"`);
  });

  it("is idempotent and does not double-prefix already rewritten URLs", () => {
    const originalHtml = `
      <script src="/dashboard/static/tailwind.min.js"></script>
      <script>fetch('/stats');</script>
    `;

    const once = rewriteDashboardHtml(originalHtml);
    const twice = rewriteDashboardHtml(once);

    expect(twice).toBe(once);
    expect(twice).not.toContain(`${DASHBOARD_PREFIX}${DASHBOARD_PREFIX}`);
  });

  it("handles empty or non-string inputs gracefully", () => {
    expect(rewriteDashboardHtml("")).toBe("");
    expect(rewriteDashboardHtml(null)).toBe(null);
    expect(rewriteDashboardHtml(undefined)).toBe(undefined);
  });
});
