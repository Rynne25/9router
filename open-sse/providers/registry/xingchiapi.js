const XINGCHI_THINKING_LEVELS = ["low", "medium", "high", "xhigh", "max", "ultra"];

const xingchiapi = {
  id: "xingchiapi",
  priority: 65,
  hasFree: false,
  alias: "xc",
  display: {
    name: "XingchiAPI",
    icon: "hub",
    color: "#6366F1",
    textIcon: "XC",
    website: "https://xingchiapi.com",
    notice: {
      text: "XingchiAPI (GPT公益) uses /v1/responses (Responses API). Live model: gpt-6.1-sol. Avoid frequent probe requests.",
      apiKeyUrl: "https://xingchiapi.com/keys",
    },
  },
  category: "apikey",
  authType: "apikey",
  thinkingConfig: {
    options: ["auto", ...XINGCHI_THINKING_LEVELS],
    defaultMode: "auto",
  },
  transport: {
    baseUrl: "https://api.xingchiapi.com/v1/responses",
    format: "openai-responses",
    headers: {
      "User-Agent": "codex_cli_rs/0.158.0",
      "x-openai-actor-authorization": "local-image-extension",
    },
  },
  models: [
    { id: "gpt-6.1-sol", name: "GPT-6.1 Sol", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-low", name: "GPT-6.1 Sol (Low)", upstreamModelId: "gpt-6.1-sol(low)", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-medium", name: "GPT-6.1 Sol (Medium)", upstreamModelId: "gpt-6.1-sol(medium)", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-high", name: "GPT-6.1 Sol (High)", upstreamModelId: "gpt-6.1-sol(high)", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-xhigh", name: "GPT-6.1 Sol (X-High)", upstreamModelId: "gpt-6.1-sol(xhigh)", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-max", name: "GPT-6.1 Sol (Max)", upstreamModelId: "gpt-6.1-sol(max)", thinkingLevels: XINGCHI_THINKING_LEVELS },
    { id: "gpt-6.1-sol-ultra", name: "GPT-6.1 Sol (Ultra)", upstreamModelId: "gpt-6.1-sol(ultra)", thinkingLevels: XINGCHI_THINKING_LEVELS },
  ],
  serviceKinds: ["llm"],
  features: {},
  passthroughModels: true,
};

export default xingchiapi;
