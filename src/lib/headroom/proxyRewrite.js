// HTML URL rewriting for the /api/headroom/proxy/* reverse proxy.
// Headroom renders its /dashboard and /dashboard/settings pages with absolute root-relative
// assets (/dashboard/static/...) and fetch calls (/stats-lifetime, /settings, etc.).
// When proxied through 9Router at /api/headroom/proxy, unrewritten root paths escape to 9Router root
// (causing 404s for Tailwind/Alpine assets and breaking dashboard styling).

export const DASHBOARD_PREFIX = "/api/headroom/proxy";

/**
 * Rewrites root-relative asset URLs, fetch calls, and location redirects in Headroom HTML
 * to route through /api/headroom/proxy/* safely and idempotently.
 *
 * @param {string} html
 * @returns {string}
 */
export function rewriteDashboardHtml(html) {
  if (typeof html !== "string" || !html) return html;

  return html
    // 1. Root-relative HTML attributes (src, href, action), excluding protocol-relative // and already-prefixed paths
    .replace(
      /\b(src|href|action)=(["'])\/(?!\/|api\/headroom\/proxy\/)/g,
      `$1=$2${DASHBOARD_PREFIX}/`
    )
    // 2. Client fetch and EventSource calls with single quotes, double quotes, or backticks
    .replace(
      /\b(fetch|EventSource)\(\s*(['"`])\/(?!\/|api\/headroom\/proxy\/)/g,
      `$1($2${DASHBOARD_PREFIX}/`
    )
    // 3. window.location or window.location.href assignments
    .replace(
      /\b(window\.location(?:\.href)?\s*=\s*)(['"`])\/(?!\/|api\/headroom\/proxy\/)/g,
      `$1$2${DASHBOARD_PREFIX}/`
    );
}
