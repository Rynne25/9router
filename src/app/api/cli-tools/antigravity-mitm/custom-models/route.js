import { NextResponse } from "next/server";
import { createRequire } from "module";
import {
  getMitmCustomModels,
  setMitmCustomModels,
  getMitmHiddenModels,
  setMitmHiddenModels,
} from "@/models";
import { writeCustomModelsForTool, writeHiddenModelsForTool } from "@/lib/mitmAliasCache";

const require = createRequire(import.meta.url);
const {
  normalizeCustomModelList,
  DEFAULT_ANTIGRAVITY_9ROUTER_MODELS,
  THINKING_EFFORT_SPECS,
} = require("@/mitm/antigravityCatalog");

// GET - Fetch custom catalog models + hidden built-in model IDs for a tool's model dropdown
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const toolName = searchParams.get("tool") || "antigravity";
    const [rawModels, hiddenModels] = await Promise.all([
      getMitmCustomModels(toolName),
      getMitmHiddenModels(toolName),
    ]);

    return NextResponse.json({
      models: normalizeCustomModelList(rawModels),
      hiddenModels: Array.isArray(hiddenModels) ? hiddenModels : [],
      presets: DEFAULT_ANTIGRAVITY_9ROUTER_MODELS,
      thinkingSpecs: THINKING_EFFORT_SPECS,
    });
  } catch (error) {
    console.log("Error fetching MITM custom models:", error.message);
    return NextResponse.json({ error: "Failed to fetch custom models" }, { status: 500 });
  }
}

// PUT - Save custom catalog models and/or hidden built-in model IDs for a tool (syncs SQLite + MITM JSON cache atomically)
export async function PUT(request) {
  try {
    const body = await request.json();
    const { tool = "antigravity", models, hiddenModels } = body || {};

    if (!tool || (!Array.isArray(models) && !Array.isArray(hiddenModels))) {
      return NextResponse.json(
        { error: "tool and models or hiddenModels array are required" },
        { status: 400 }
      );
    }

    let finalModels;
    if (Array.isArray(models)) {
      finalModels = normalizeCustomModelList(models);
      await setMitmCustomModels(tool, finalModels);
      writeCustomModelsForTool(tool, finalModels);
    } else {
      finalModels = normalizeCustomModelList(await getMitmCustomModels(tool));
    }

    let finalHidden;
    if (Array.isArray(hiddenModels)) {
      finalHidden = [...new Set(hiddenModels.map((x) => String(x || "").trim()).filter(Boolean))];
      await setMitmHiddenModels(tool, finalHidden);
      writeHiddenModelsForTool(tool, finalHidden);
    } else {
      finalHidden = await getMitmHiddenModels(tool);
    }

    return NextResponse.json({
      success: true,
      models: finalModels,
      hiddenModels: finalHidden,
    });
  } catch (error) {
    console.log("Error saving MITM custom models:", error.message);
    return NextResponse.json({ error: "Failed to save custom models" }, { status: 500 });
  }
}
