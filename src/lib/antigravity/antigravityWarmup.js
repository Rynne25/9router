import { ANTIGRAVITY_IDE_USER_AGENT, ANTIGRAVITY_IDE_VERSION } from "../../../open-sse/providers/shared.js";
import { proxyAwareFetch } from "../../../open-sse/utils/proxyFetch.js";
import { exchangeRefreshToken, checkErrorAndVerification } from "./antigravityOAuth.js";

const GENERATE_CONTENT_ENDPOINT = "https://daily-cloudcode-pa.googleapis.com/v1internal:generateContent";
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

function isAccessTokenStale(connection) {
  if (!connection?.accessToken) return true;
  if (!connection.expiresAt) return false;
  const expiresMs = new Date(connection.expiresAt).getTime();
  return Number.isFinite(expiresMs) && expiresMs - Date.now() <= TOKEN_REFRESH_BUFFER_MS;
}

function extractWarmupText(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return "OK";

  const collectFromObj = (obj) => {
    const parts =
      obj?.candidates?.[0]?.content?.parts ||
      obj?.response?.candidates?.[0]?.content?.parts ||
      [];
    return parts
      .filter((p) => p && typeof p.text === "string" && !p.thought)
      .map((p) => p.text)
      .join("");
  };

  try {
    const parsed = JSON.parse(trimmed);
    const extracted = collectFromObj(parsed).trim();
    return extracted || "OK";
  } catch {
    // Handle SSE payloads ("data: {...}") returned by some generateContent upstreams
    let combined = "";
    let parsedAnyFrame = false;
    for (const line of trimmed.split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith("data:")) continue;
      const jsonStr = s.slice(5).trim();
      if (!jsonStr || jsonStr === "[DONE]") continue;
      try {
        const frame = JSON.parse(jsonStr);
        parsedAnyFrame = true;
        combined += collectFromObj(frame);
      } catch {
        // Ignore partial frames
      }
    }
    if (parsedAnyFrame) {
      return combined.trim() || "OK";
    }
    return "OK";
  }
}

/**
 * 5. warmupAccount(connection, options)
 * Sends prompt 'Say hi' (maxOutputTokens: 64) to gemini-4-hydrogen-low/medium to activate 7-day Weekly Quota Timer.
 *
 * @param {object} connection - Provider connection object
 * @param {{ proxyConfig?: object|null }} [options]
 * @returns {Promise<{ ok: boolean, model: string, text: string, activated: boolean, status?: number|null, quotaExhausted?: boolean, verification?: object, newTokens?: object|null }>}
 */
export async function warmupAccount(connection, options = {}) {
  if (!connection) {
    throw new Error("Connection is required for warmup");
  }

  const proxyConfig = options?.proxyConfig || null;
  let newTokens = null;

  // Proactively refresh expired/missing access tokens when refreshToken exists
  let accessToken = connection.accessToken;
  if (connection.refreshToken && isAccessTokenStale(connection)) {
    try {
      const tokens = await exchangeRefreshToken(connection.refreshToken);
      if (tokens?.access_token) {
        accessToken = tokens.access_token;
        newTokens = {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token || connection.refreshToken,
          expiresIn: tokens.expires_in,
          expiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
        };
      }
    } catch (refreshErr) {
      if (!accessToken) {
        throw refreshErr;
      }
    }
  }

  if (!accessToken) {
    throw new Error("No access token or refresh token available for connection warmup");
  }

  const projectId = connection.projectId || connection.providerSpecificData?.projectId || "";
  const candidateModels = ["gemini-4-hydrogen-low", "gemini-4-hydrogen-medium"];
  let lastError = null;
  let refreshedOn401 = Boolean(newTokens);

  const sendWarmupRequest = async (model, token) => {
    const payload = {
      project: projectId,
      model,
      userAgent: "antigravity",
      request: {
        contents: [
          {
            role: "user",
            parts: [{ text: "Say hi" }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 64,
        },
      },
    };

    return proxyAwareFetch(
      GENERATE_CONTENT_ENDPOINT,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "User-Agent": ANTIGRAVITY_IDE_USER_AGENT,
          "X-Client-Name": "antigravity",
          "X-Client-Version": ANTIGRAVITY_IDE_VERSION,
          "x-request-source": "local",
        },
        body: JSON.stringify(payload),
      },
      proxyConfig
    );
  };

  for (const model of candidateModels) {
    try {
      let response = await sendWarmupRequest(model, accessToken);

      if (response.status === 401 && !refreshedOn401 && connection.refreshToken) {
        refreshedOn401 = true;
        try {
          const tokens = await exchangeRefreshToken(connection.refreshToken);
          if (tokens?.access_token) {
            accessToken = tokens.access_token;
            newTokens = {
              accessToken: tokens.access_token,
              refreshToken: tokens.refresh_token || connection.refreshToken,
              expiresIn: tokens.expires_in,
              expiresAt: new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString(),
            };
            response = await sendWarmupRequest(model, accessToken);
          }
        } catch {
          // Keep original 401 response for error handling below
        }
      }

      if (!response.ok) {
        const errorText = await response.text();
        let errorData = null;
        try {
          errorData = JSON.parse(errorText);
        } catch {
          // Ignore
        }
        const err = new Error(`Warmup failed on ${model} (${response.status}): ${errorText}`);
        err.status = response.status;
        err.data = errorData;
        lastError = err;

        // If 404 / model not found, try next candidate model
        if (response.status === 404 || errorText.includes("not found")) {
          continue;
        }

        const verification = checkErrorAndVerification(err);
        if (verification.isVerificationRequired) {
          return {
            ok: false,
            status: response.status,
            model,
            text: "",
            activated: false,
            error: err.message,
            verification,
            newTokens,
          };
        }
        continue;
      }

      const rawText = await response.text();
      const text = extractWarmupText(rawText);

      return {
        ok: true,
        status: 200,
        model,
        text,
        activated: true,
        newTokens,
      };
    } catch (err) {
      lastError = err;
    }
  }

  const verification = checkErrorAndVerification(lastError);
  return {
    ok: false,
    status: lastError?.status || verification?.status || null,
    quotaExhausted: Number(lastError?.status) === 429,
    model: candidateModels[0],
    text: "",
    activated: false,
    error: lastError?.message || "Warmup failed on all candidate models",
    verification,
    newTokens,
  };
}
