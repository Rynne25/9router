"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button } from "@/shared/components";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";

function PassthroughModelRow({ modelId, fullModel, copied, onCopy, onDeleteAlias, onTest, testStatus, isTesting }) {
  const borderColor = testStatus === "ok"
    ? "border-emerald-400/40"
    : testStatus === "error"
      ? "border-rose-400/40"
      : "border-white/10 hover:border-sky-400/35";

  const iconColor = testStatus === "ok"
    ? "#34D399"
    : testStatus === "error"
      ? "#FB7185"
      : undefined;

  return (
    <div className={`glass-well flex items-center gap-3 p-3 rounded-xl border ${borderColor} transition-colors`}>
      <span
        className="material-symbols-outlined text-base text-sky-400"
        style={iconColor ? { color: iconColor } : undefined}
      >
        {testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-main truncate">{modelId}</p>
        <div className="flex items-center gap-1.5 mt-1">
          <code className="text-xs text-text-muted font-mono rounded bg-white/[0.04] px-1.5 py-0.5">{fullModel}</code>
          <div className="relative group/btn">
            <button
              type="button"
              onClick={() => onCopy(fullModel, `model-${modelId}`)}
              className="p-1 rounded-lg text-text-muted hover:bg-white/10 hover:text-sky-300 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">
                {copied === `model-${modelId}` ? "check" : "content_copy"}
              </span>
            </button>
          </div>
          {onTest && (
            <div className="relative group/btn">
              <button
                type="button"
                onClick={onTest}
                disabled={isTesting}
                className="p-1 rounded-lg text-text-muted hover:bg-white/10 hover:text-sky-300 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm" style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}>
                  {isTesting ? "progress_activity" : "science"}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onDeleteAlias}
        className="p-1.5 rounded-lg text-text-muted hover:bg-rose-500/15 hover:text-rose-400 transition-colors cursor-pointer"
        title="Xóa model"
      >
        <span className="material-symbols-outlined text-sm">delete</span>
      </button>
    </div>
  );
}

PassthroughModelRow.propTypes = {
  modelId: PropTypes.string.isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onTest: PropTypes.func,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isTesting: PropTypes.bool,
};

export default function PassthroughModelsSection({ providerAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onAddCustomModel, onDeleteCustomModel }) {
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);

  const allModels = getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias,
    type: "llm",
  });

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();

    if (allModels.some((model) => model.id === modelId)) {
      alert("Model đã tồn tại cho nhà cung cấp này.");
      return;
    }

    setAdding(true);
    try {
      await onAddCustomModel(modelId);
      setNewModel("");
    } catch (error) {
      console.log("Error adding model:", error);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-text-muted">
        OpenRouter hỗ trợ mọi model. Thêm model và đặt alias để gọi nhanh chóng.
      </p>

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label htmlFor="new-model-input" className="text-xs text-text-muted mb-1 block">Model ID (từ OpenRouter)</label>
          <input
            id="new-model-input"
            type="text"
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder="anthropic/claude-3-5-sonnet"
            className="glass-well w-full px-3 py-2 text-xs font-mono rounded-xl text-text-main focus:outline-none focus:border-sky-400/50"
          />
        </div>
        <Button size="sm" icon="add" onClick={handleAdd} disabled={!newModel.trim() || adding}>
          {adding ? "Đang thêm..." : "Thêm"}
        </Button>
      </div>

      {allModels.length > 0 && (
        <div className="flex flex-col gap-2.5">
          {allModels.map(({ id, fullModel, alias, source }) => (
            <PassthroughModelRow
              key={`${source}-${fullModel}`}
              modelId={id}
              fullModel={fullModel}
              copied={copied}
              onCopy={onCopy}
              onDeleteAlias={() => source === "custom" ? onDeleteCustomModel(id) : onDeleteAlias(alias)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

PassthroughModelsSection.propTypes = {
  providerAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
};
