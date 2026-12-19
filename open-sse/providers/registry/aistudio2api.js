const AISTUDIO2API_DEFAULT_ORIGIN = "http://127.0.0.1:2048";

const aistudio2api = {
  id: "aistudio2api",
  priority: 15,
  hasFree: true,
  alias: "aistudio2api",
  aliases: ["as2a", "aistudio"],
  uiAlias: "aistudio2api",
  display: {
    name: "AIStudio2API",
    icon: "auto_awesome",
    color: "#4285F4",
    textIcon: "AS",
    website: "https://github.com/Mag1cFall/AIStudio2API",
    notice: {
      text: "Local or remote AIStudio2API server (default http://127.0.0.1:2048). Supports Gemini, OpenAI, Responses, Anthropic, Nano Banana images, TTS, STT, Video & Decisions.",
      signupUrl: "https://github.com/Mag1cFall/AIStudio2API",
    },
  },
  category: "freeTier",
  authType: "apikey",
  authModes: ["apikey"],
  apiKeyOptionalWith: "baseUrl",
  hasProviderSpecificData: true,
  transport: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1beta/models`,
    format: "gemini",
    // Slow-thinking Gemini 4 models (e.g. Hydrogen/Neon extra_high) can take >60s before first token.
    stallTimeoutMs: 600000,
    timeoutMs: 120000,
    auth: {
      combined: true,
      header: "x-goog-api-key",
      scheme: "raw",
    },
    retry: {
      "429": { attempts: 0, delayMs: 0 },
      "503": { attempts: 0, delayMs: 0 },
    },
    modelsFetcher: {
      url: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/models`,
      type: "openai",
    },
  },
  transports: [
    {
      format: "gemini",
      baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1beta/models`,
      auth: { combined: true, header: "x-goog-api-key", scheme: "raw" },
    },
    {
      format: "openai",
      baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/chat/completions`,
      auth: { combined: true, header: "Authorization", scheme: "bearer" },
    },
    {
      format: "openai-responses",
      baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/responses`,
      auth: { combined: true, header: "Authorization", scheme: "bearer" },
    },
    {
      format: "claude",
      baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/messages`,
      auth: { combined: true, header: "x-api-key", scheme: "raw", anthropicVersion: true },
    },
  ],
  serviceKinds: ["llm", "image", "tts", "stt", "video", "webSearch", "systemone"],
  imageConfig: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/images/generations`,
  },
  ttsConfig: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/audio/speech`,
    defaultModel: "gemini-3.8-flash-tts",
    authType: "apikey",
    authHeader: "bearer",
    format: "openai",
  },
  sttConfig: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/audio/transcriptions`,
    authType: "apikey",
    authHeader: "bearer",
    format: "openai",
  },
  videoConfig: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1/videos`,
  },
  searchViaChat: {
    defaultModel: "gemini-3.8-flash-search",
    endpoint: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1beta/models/{model}:generateContent`,
    pricingUrl: "https://github.com/Mag1cFall/AIStudio2API",
    freeTier: "Google Search grounding through your AIStudio2API instance.",
  },
  systemoneConfig: {
    baseUrl: `${AISTUDIO2API_DEFAULT_ORIGIN}/v1beta/decisions`,
    path: "/v1beta/decisions",
  },
  models: [
    // AIStudio2API Flagship Series (Helium, 3.8 Flash, Neon, Argon, Hydrogen + dedicated thinking variants)
    { id: "gemini-helium", name: "Gemini Helium" },
    { id: "gemini-helium-minimal", name: "Gemini Helium (Minimal)", upstreamModelId: "gemini-helium(minimal)", thinkingLevels: ["minimal", "low", "medium", "high", "extra"] },
    { id: "gemini-helium-low", name: "Gemini Helium (Low)", upstreamModelId: "gemini-helium(low)", thinkingLevels: ["minimal", "low", "medium", "high", "extra"] },
    { id: "gemini-helium-medium", name: "Gemini Helium (Medium)", upstreamModelId: "gemini-helium(medium)", thinkingLevels: ["minimal", "low", "medium", "high", "extra"] },
    { id: "gemini-helium-high", name: "Gemini Helium (High)", upstreamModelId: "gemini-helium(high)", thinkingLevels: ["minimal", "low", "medium", "high", "extra"] },
    { id: "gemini-helium-extra", name: "Gemini Helium (Extra)", upstreamModelId: "gemini-helium(extra)", thinkingLevels: ["minimal", "low", "medium", "high", "extra"] },
    { id: "gemini-helium-search", name: "Gemini Helium (Search)" },

    { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
    { id: "gemini-3.8-flash-low", name: "Gemini 3.8 Flash (Low)", upstreamModelId: "gemini-3.8-flash(low)", thinkingLevels: ["low", "medium", "high"] },
    { id: "gemini-3.8-flash-medium", name: "Gemini 3.8 Flash (Medium)", upstreamModelId: "gemini-3.8-flash(medium)", thinkingLevels: ["low", "medium", "high"] },
    { id: "gemini-3.8-flash-high", name: "Gemini 3.8 Flash (High)", upstreamModelId: "gemini-3.8-flash(high)", thinkingLevels: ["low", "medium", "high"] },
    { id: "gemini-3.8-flash-search", name: "Gemini 3.8 Flash (Search)" },

    { id: "gemini-4-neon", name: "Gemini 4 Neon" },
    { id: "gemini-4-neon-low", name: "Gemini 4 Neon (Low)", upstreamModelId: "gemini-4-neon(low)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-neon-medium", name: "Gemini 4 Neon (Medium)", upstreamModelId: "gemini-4-neon(medium)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-neon-high", name: "Gemini 4 Neon (High)", upstreamModelId: "gemini-4-neon(high)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-neon-extra", name: "Gemini 4 Neon (Extra)", upstreamModelId: "gemini-4-neon(extra)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-neon-search", name: "Gemini 4 Neon (Search)" },

    { id: "gemini-4-argon", name: "Gemini 4 Argon" },
    { id: "gemini-4-argon-low", name: "Gemini 4 Argon (Low)", upstreamModelId: "gemini-4-argon(low)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-argon-medium", name: "Gemini 4 Argon (Medium)", upstreamModelId: "gemini-4-argon(medium)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-argon-high", name: "Gemini 4 Argon (High)", upstreamModelId: "gemini-4-argon(high)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-argon-extra", name: "Gemini 4 Argon (Extra)", upstreamModelId: "gemini-4-argon(extra)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-argon-search", name: "Gemini 4 Argon (Search)" },

    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
    { id: "gemini-4-hydrogen-low", name: "Gemini 4 Hydrogen (Low)", upstreamModelId: "gemini-4-hydrogen(low)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-hydrogen-medium", name: "Gemini 4 Hydrogen (Medium)", upstreamModelId: "gemini-4-hydrogen(medium)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-hydrogen-high", name: "Gemini 4 Hydrogen (High)", upstreamModelId: "gemini-4-hydrogen(high)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-hydrogen-extra", name: "Gemini 4 Hydrogen (Extra)", upstreamModelId: "gemini-4-hydrogen(extra)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-hydrogen-search", name: "Gemini 4 Hydrogen (Search)" },

    { id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
    { id: "gemini-4-carbon-low", name: "Gemini 4 Carbon (Low)", upstreamModelId: "gemini-4-carbon(low)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-carbon-medium", name: "Gemini 4 Carbon (Medium)", upstreamModelId: "gemini-4-carbon(medium)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-carbon-high", name: "Gemini 4 Carbon (High)", upstreamModelId: "gemini-4-carbon(high)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-carbon-extra", name: "Gemini 4 Carbon (Extra)", upstreamModelId: "gemini-4-carbon(extra)", thinkingLevels: ["low", "medium", "high", "extra"] },
    { id: "gemini-4-carbon-search", name: "Gemini 4 Carbon (Search)" },
    { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite" },
    { id: "gemini-3.5-flash-lite-search", name: "Gemini 3.5 Flash Lite (Search)" },
    { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview" },
    { id: "gemini-3.1-pro-preview-search", name: "Gemini 3.1 Pro Preview (Search)" },
    { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" },
    { id: "gemini-3.6-flash-search", name: "Gemini 3.6 Flash (Search)" },
    { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite" },
    { id: "gemini-3.1-flash-lite-search", name: "Gemini 3.1 Flash Lite (Search)" },
    { id: "gemini-3-flash-preview", name: "Gemini 3 Flash Preview" },
    { id: "gemini-3-flash-preview-search", name: "Gemini 3 Flash Preview (Search)" },
    { id: "gemini-pro-latest", name: "Gemini Pro Latest" },
    { id: "gemini-pro-latest-search", name: "Gemini Pro Latest (Search)" },
    { id: "gemini-flash-latest", name: "Gemini Flash Latest" },
    { id: "gemini-flash-latest-search", name: "Gemini Flash Latest (Search)" },
    { id: "gemini-flash-lite-latest", name: "Gemini Flash-Lite Latest" },
    { id: "gemini-flash-lite-latest-search", name: "Gemini Flash-Lite Latest (Search)" },
    { id: "gemini-robotics-er-2-preview", name: "Gemini Robotics-ER 2 Preview" },
    { id: "gemini-robotics-er-2-preview-search", name: "Gemini Robotics-ER 2 Preview (Search)" },
    { id: "gemma-4-31b-it", name: "Gemma 4 31B IT" },
    { id: "gemma-4-31b-it-search", name: "Gemma 4 31B IT (Search)" },
    { id: "gemma-4-26b-a4b-it", name: "Gemma 4 26B A4B IT" },
    { id: "gemma-4-26b-a4b-it-search", name: "Gemma 4 26B A4B IT (Search)" },
    { id: "deep-research-preview-04-2026", name: "Deep Research Preview 04-2026" },
    { id: "deep-research-preview-04-2026-search", name: "Deep Research Preview 04-2026 (Search)" },
    { id: "deep-research-max-preview-04-2026", name: "Deep Research Max Preview 04-2026" },
    { id: "deep-research-max-preview-04-2026-search", name: "Deep Research Max Preview 04-2026 (Search)" },
    { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
    { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },

    // Image Generation (Nano Banana)
    { id: "gemini-nano-banana-3", name: "Nano Banana 3", kind: "image", params: ["n", "size", "quality", "output_format", "output_compression", "background", "complexity", "frame_count"] },
    { id: "gemini-nano-banana-3-search", name: "Nano Banana 3 (Search)", kind: "image", params: ["n", "size", "quality", "output_format", "output_compression", "background", "complexity", "frame_count"] },
    { id: "gemini-nano-banana-2.1", name: "Nano Banana 2.1", kind: "image", params: ["n", "size", "quality", "output_format"] },
    { id: "gemini-nano-banana-2.1-search", name: "Nano Banana 2.1 (Search)", kind: "image", params: ["n", "size", "quality", "output_format"] },
    { id: "gemini-3.1-flash-lite-image", name: "Nano Banana 2 Lite", kind: "image", params: ["n", "size", "quality", "output_format"] },
    { id: "gemini-3.1-flash-image", name: "Nano Banana 2", kind: "image", params: ["n", "size", "quality", "output_format"] },
    { id: "gemini-3-pro-image", name: "Nano Banana Pro", kind: "image", params: ["n", "size", "quality", "output_format"] },
    { id: "gemini-2.5-flash-image", name: "Nano Banana", kind: "image", params: ["n", "size", "quality", "output_format"] },

    // Text-to-Speech
    { id: "gemini-3.8-flash-tts", name: "Gemini 3.8 Flash TTS", kind: "tts", params: ["voice", "response_format"] },
    { id: "gemini-3.8-flash-lite-tts", name: "Gemini 3.8 Flash Lite TTS", kind: "tts", params: ["voice", "response_format"] },
    { id: "gemini-3.1-flash-tts-preview", name: "Gemini 3.1 Flash TTS Preview", kind: "tts", params: ["voice", "response_format"] },
    { id: "gemini-2.5-pro-preview-tts", name: "Gemini 2.5 Pro Preview TTS", kind: "tts", params: ["voice", "response_format"] },
    { id: "gemini-2.5-flash-preview-tts", name: "Gemini 2.5 Flash Preview TTS", kind: "tts", params: ["voice", "response_format"] },

    // Speech-to-Text (Transcribe)
    { id: "gemini-transcribe-1", name: "Gemini Transcribe 1", kind: "stt", params: ["language", "languages", "source_text", "keywords", "prompt", "response_format", "timestamp_granularities"] },
    { id: "gemini-3.5-transcribe", name: "Gemini 3.5 Transcribe", kind: "stt", params: ["language", "languages", "source_text", "keywords", "prompt", "response_format", "timestamp_granularities"] },

    // Video (Omni)
    { id: "gemini-omni-1.2-flash", name: "Gemini Omni 1.2 Flash", kind: "video", params: ["seconds", "size"] },

    // Decision (System One)
    { id: "gemini-decision-2", name: "Gemini Decision 2", kind: "systemone" },
    { id: "gemini-decision-1", name: "Gemini Decision 1", kind: "systemone" },
  ],
  passthroughModels: true,
};

export default aistudio2api;
