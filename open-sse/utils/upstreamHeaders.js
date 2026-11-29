const FORWARDED = new Set([
  "retry-after",
  "x-should-retry",
  "x-9router-provider",
  "x-9router-resolved-model",
  "x-9router-context-window",
]);
const FORWARDED_PREFIX = "anthropic-ratelimit-";

export function buildRouterResponseHeaders({ provider, resolvedModel, contextWindow } = {}) {
  const out = {};
  if (provider) out["x-9router-provider"] = String(provider);
  if (resolvedModel) out["x-9router-resolved-model"] = String(resolvedModel);
  if (typeof contextWindow === "number" && Number.isFinite(contextWindow) && contextWindow > 0) {
    out["x-9router-context-window"] = String(contextWindow);
  }
  return out;
}

export function applyRouterResponseHeaders(response, routerMeta) {
  if (!response || !routerMeta) return response;
  const extra = buildRouterResponseHeaders(routerMeta);
  const entries = Object.entries(extra);
  if (entries.length === 0) return response;

  try {
    if (typeof response.headers?.set === "function") {
      for (const [key, value] of entries) response.headers.set(key, value);
      return response;
    }
  } catch {
    // Immutable Headers (e.g. Response.json or frozen response): clone with merged headers
  }

  const headers = new Headers(response.headers || undefined);
  for (const [key, value] of entries) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function upstreamResponseHeaders(headers, routerMeta = null) {
  const out = {};
  if (typeof headers?.forEach === "function") {
    headers.forEach((value, name) => {
      const key = name.toLowerCase();
      if (FORWARDED.has(key) || key.startsWith(FORWARDED_PREFIX)) out[key] = value;
    });
  }
  if (routerMeta) {
    Object.assign(out, buildRouterResponseHeaders(routerMeta));
  }
  return out;
}
