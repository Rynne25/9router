import { resolveAIStudio2ApiBaseUrl } from "../../config/providers.js";

const videoAdapter = {
  buildRequest({ action, requestId, rawBody, contentType, idempotencyKey, credentials, token }) {
    const origin = resolveAIStudio2ApiBaseUrl(credentials);
    const method = requestId ? "GET" : "POST";
    const url = requestId
      ? `${origin}/v1/videos/${encodeURIComponent(requestId)}`
      : `${origin}/v1/videos`;

    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const account = String(credentials?.providerSpecificData?.aistudioAccount || "").trim();
    if (account) headers["X-AIStudio-Account"] = account;
    if (method === "POST" && contentType) headers["Content-Type"] = contentType;
    if (method === "POST" && idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    if (method === "POST" && action === "edits" && typeof rawBody === "string") {
      try {
        const parsed = JSON.parse(rawBody);
        return { method, url, headers, body: JSON.stringify(parsed) };
      } catch { /* forward rawBody verbatim */ }
    }

    return {
      method,
      url,
      headers,
      body: method === "POST" ? rawBody : undefined,
    };
  },
};

export default videoAdapter;
