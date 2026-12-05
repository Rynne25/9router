import { NextResponse } from "next/server";
import { getModelAliases, setModelAlias, getCustomModels } from "@/models";
import { getDisabledModels } from "@/lib/disabledModelsDb";
import { AI_MODELS } from "@/shared/constants/config";
import { getProviderAlias, ALIAS_TO_ID } from "@/shared/constants/providers";
import { getCapabilitiesForModel } from "open-sse/providers/capabilities.js";
import { getOrSetServerCache, invalidateServerCache } from "@/lib/serverCache";

const MODELS_CACHE_KEY = "api:models:list";

// GET /api/models - Get models with aliases (pre-serialized SWR cache)
export async function GET(request) {
  try {
    const force = request ? new URL(request.url).searchParams.get("refresh") === "1" : false;
    const jsonPayload = await getOrSetServerCache(
      MODELS_CACHE_KEY,
      async () => {
        const [modelAliases, disabled, rawCustomModels] = await Promise.all([
          getModelAliases(),
          getDisabledModels(),
          getCustomModels(),
        ]);

        const models = AI_MODELS
          .filter((m) => {
            const alias = getProviderAlias(m.provider) || m.provider;
            const list = disabled[alias] || disabled[m.provider] || [];
            return !list.includes(m.model);
          })
          .map((m) => {
            const fullModel = `${m.provider}/${m.model}`;
            const providerAlias = getProviderAlias(m.provider) || m.provider;
            const routedModel = `${providerAlias}/${m.model}`;
            const c = getCapabilitiesForModel(m.provider, m.model);
            return {
              ...m,
              fullModel,
              routedModel,
              alias: modelAliases[fullModel] || m.model,
              caps: {
                vision: c.vision,
                search: c.search,
                reasoning: c.reasoning,
                contextWindow: c.contextWindow,
                maxOutput: c.maxOutput,
              },
            };
          });

        const seenFull = new Set(models.map((m) => m.fullModel));
        const seenRouted = new Set(models.map((m) => m.routedModel));
        const customModels = rawCustomModels.filter((m) => {
          if (!m?.id || (m.kind || m.type || "llm") !== "llm") return false;
          if (seenRouted.has(`${m.providerAlias}/${m.id}`)) return false;
          return !seenFull.has(`${m.providerAlias}/${m.id}`);
        });
        for (const m of customModels) {
          const fullModel = `${m.providerAlias}/${m.id}`;
          const providerId = ALIAS_TO_ID[m.providerAlias] || m.providerAlias;
          const c = getCapabilitiesForModel(providerId, m.id);
          models.push({
            provider: m.providerAlias,
            model: m.id,
            name: m.name || m.id,
            fullModel,
            routedModel: fullModel,
            alias: modelAliases[fullModel] || m.id,
            caps: {
              vision: c.vision,
              search: c.search,
              reasoning: c.reasoning,
              contextWindow: c.contextWindow,
              maxOutput: c.maxOutput,
              ...(m.caps || {}),
            },
          });
        }

        return JSON.stringify({ models });
      },
      { ttlMs: 30000, staleMs: 120000, force }
    );

    return new NextResponse(jsonPayload, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.log("Error fetching models:", error);
    return NextResponse.json({ error: "Failed to fetch models" }, { status: 500 });
  }
}

// PUT /api/models - Update model alias
export async function PUT(request) {
  try {
    const body = await request.json();
    const { model, alias } = body;

    if (!model || !alias) {
      return NextResponse.json({ error: "Model and alias required" }, { status: 400 });
    }

    const modelAliases = await getModelAliases();

    // Check if alias already exists for different model
    const existingModel = Object.entries(modelAliases).find(
      ([key, val]) => val === alias && key !== model
    );

    if (existingModel) {
      return NextResponse.json({ error: "Alias already in use" }, { status: 400 });
    }

    // Update alias
    await setModelAlias(model, alias);
    invalidateServerCache(MODELS_CACHE_KEY);

    return NextResponse.json({ success: true, model, alias });
  } catch (error) {
    console.log("Error updating alias:", error);
    return NextResponse.json({ error: "Failed to update alias" }, { status: 500 });
  }
}
