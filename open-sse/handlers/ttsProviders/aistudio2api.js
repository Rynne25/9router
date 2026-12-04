import { resolveAIStudio2ApiBaseUrl } from "../../config/providers.js";
import { PROVIDER_MODELS } from "../../providers/index.js";
import { parseModelVoice, responseToBase64, throwUpstreamError } from "./_base.js";

const DEFAULT_MODEL = "gemini-3.8-flash-tts";
const DEFAULT_VOICE = "Kore";

const ttsAdapter = {
  async synthesize(text, model, credentials, responseFormat = "mp3", opts = {}) {
    const origin = resolveAIStudio2ApiBaseUrl(credentials);
    const ttsModels = (PROVIDER_MODELS.aistudio2api || []).filter((m) => (m.kind || m.type) === "tts");
    const { modelId, voiceId } = parseModelVoice(model, DEFAULT_MODEL, DEFAULT_VOICE, ttsModels);
    const upstreamFormat = responseFormat === "json" ? "wav" : (responseFormat || "mp3");

    const headers = { "Content-Type": "application/json" };
    const token = String(credentials?.apiKey || credentials?.accessToken || "").trim();
    const account = String(credentials?.providerSpecificData?.aistudioAccount || "").trim();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (account) headers["X-AIStudio-Account"] = account;

    const payload = {
      model: modelId,
      input: text,
      voice: voiceId || DEFAULT_VOICE,
      response_format: upstreamFormat,
    };
    if (opts?.style) {
      payload.instructions = opts.style;
    }

    const res = await fetch(`${origin}/v1/audio/speech`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      await throwUpstreamError(res);
    }

    return responseToBase64(res, upstreamFormat);
  },
};

export default ttsAdapter;
