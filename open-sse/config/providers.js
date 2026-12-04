// Barrel: PROVIDERS now built from providers/registry (transport co-located with models)
import { PROVIDERS } from "../providers/index.js";
export { PROVIDERS, PROVIDER_OAUTH } from "../providers/index.js";

export const OLLAMA_LOCAL_DEFAULT_HOST = "http://localhost:11434";

export function resolveOllamaLocalHost(credentials) {
  const raw = credentials?.providerSpecificData?.baseUrl?.trim();
  return (raw || OLLAMA_LOCAL_DEFAULT_HOST).replace(/\/$/, "");
}

export const AISTUDIO2API_DEFAULT_HOST = "http://127.0.0.1:2048";

const AISTUDIO2API_PATH_SUFFIX_RE = /\/(?:v1beta\/models|v1beta|v1\/chat\/completions|v1\/responses|v1\/messages|v1\/models|v1\/images\/generations|v1\/audio\/speech|v1\/audio\/transcriptions|v1\/videos|v1)\/?$/i;

/**
 * Normalize an AIStudio2API connection baseUrl down to its server origin
 * (e.g. "http://127.0.0.1:2048/v1" or "http://127.0.0.1:2048/" → "http://127.0.0.1:2048").
 */
export function resolveAIStudio2ApiBaseUrl(credentials) {
  const raw = credentials?.providerSpecificData?.baseUrl?.trim();
  if (!raw) return AISTUDIO2API_DEFAULT_HOST;
  const cleaned = raw.replace(/\/+$/, "").replace(AISTUDIO2API_PATH_SUFFIX_RE, "");
  return cleaned.replace(/\/+$/, "") || AISTUDIO2API_DEFAULT_HOST;
}

// Region URLs single-source from registry xiaomi-tokenplan.transport
export const XIAOMI_TOKENPLAN_REGIONS = PROVIDERS["xiaomi-tokenplan"]?.regions || {};
export const XIAOMI_TOKENPLAN_DEFAULT_REGION = PROVIDERS["xiaomi-tokenplan"]?.defaultRegion;

export function resolveXiaomiTokenplanBaseUrl(credentials) {
  const region = credentials?.providerSpecificData?.region;
  return XIAOMI_TOKENPLAN_REGIONS[region] || XIAOMI_TOKENPLAN_REGIONS[XIAOMI_TOKENPLAN_DEFAULT_REGION];
}
