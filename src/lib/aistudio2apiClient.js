import { getProviderConnections } from "@/lib/localDb";
import { resolveAIStudio2ApiBaseUrl } from "open-sse/config/providers.js";

export const DEFAULT_AISTUDIO2API_ORIGIN = "http://127.0.0.1:2048";

export async function getAIStudio2ApiConfig(request = null) {
  let origin = DEFAULT_AISTUDIO2API_ORIGIN;
  let apiKey = "";

  // Check request headers/params first
  if (request) {
    const headerUrl = request.headers?.get?.("x-aistudio-base-url");
    if (headerUrl) origin = resolveAIStudio2ApiBaseUrl({ providerSpecificData: { baseUrl: headerUrl } });
    const headerKey = request.headers?.get?.("x-aistudio-api-key");
    if (headerKey) apiKey = headerKey;
  }

  // Fallback to active connection in localDb
  try {
    const conns = await getProviderConnections({ provider: "aistudio2api" });
    const active = conns.find((c) => c && c.isActive !== false) || conns[0];
    if (active) {
      if (active.providerSpecificData?.baseUrl) {
        origin = resolveAIStudio2ApiBaseUrl(active);
      }
      if (active.apiKey && !apiKey) {
        apiKey = active.apiKey;
      }
    }
  } catch {
    /* fallback to default */
  }

  return { origin, apiKey };
}

export async function fetchAIStudio2Api(path, options = {}, request = null) {
  const { origin, apiKey } = await getAIStudio2ApiConfig(request);
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${origin}${cleanPath}`;

  const headers = {
    Accept: "application/json",
    ...(options.headers || {}),
  };
  if (apiKey && !headers.Authorization && !headers["x-goog-api-key"]) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 10000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const mergedSignal = options.signal
    ? (typeof AbortSignal.any === "function" ? AbortSignal.any([options.signal, controller.signal]) : options.signal)
    : controller.signal;

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: mergedSignal,
      cache: "no-store",
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}
