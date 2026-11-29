"use client";

import PropTypes from "prop-types";
import ModelRow from "../ModelRow";
import ModelFamilyCard, { buildModelFamilies } from "./ModelFamilyCard";

/**
 * Render built-in provider models either as flat ModelRows, a 2-column grid of ModelFamilyCards,
 * or collapsible series groups (Gemini 4, Gemini 3.x, Claude, Khác) for large catalogs.
 */
export default function ModelSeriesGroupList({
  providerId,
  providerStorageAlias,
  providerDisplayAlias,
  displayModels,
  modelAliases,
  copied,
  onCopy,
  onSetAlias,
  onDeleteAlias,
  modelTestResults,
  onTest,
  testingModelIds,
  onDisable,
  getCaps,
  resolveThinkingSuffix,
}) {
  const families = buildModelFamilies(displayModels);
  const hasMultiVariant = families.some((f) => f.variants.length > 1);

  const renderFam = (fam) => (
    <ModelFamilyCard
      key={fam.familyId}
      family={fam}
      providerStorageAlias={providerStorageAlias}
      providerDisplayAlias={providerDisplayAlias}
      providerId={providerId}
      modelAliases={modelAliases}
      copied={copied}
      onCopy={onCopy}
      onSetAlias={onSetAlias}
      onDeleteAlias={onDeleteAlias}
      modelTestResults={modelTestResults}
      onTest={onTest}
      testingModelIds={testingModelIds}
      onDisable={onDisable}
      getCaps={getCaps}
      resolveThinkingSuffix={resolveThinkingSuffix}
    />
  );

  if (!hasMultiVariant) {
    return displayModels.map((model) => {
      const fullModel = `${providerStorageAlias}/${model.id}`;
      const oldFormatModel = `${providerId}/${model.id}`;
      const existingAlias = Object.entries(modelAliases).find(
        ([, m]) => m === fullModel || m === oldFormatModel
      )?.[0];
      return (
        <ModelRow
          key={model.id}
          model={model}
          fullModel={`${providerDisplayAlias}/${model.id}`}
          alias={existingAlias}
          copied={copied}
          onCopy={onCopy}
          onSetAlias={(alias) => onSetAlias(model.id, alias, providerStorageAlias)}
          onDeleteAlias={() => onDeleteAlias(existingAlias)}
          testStatus={modelTestResults[model.id]}
          onTest={onTest ? () => onTest(model.id) : undefined}
          isTesting={testingModelIds.has(model.id)}
          isFree={model.isFree}
          onDisable={() => onDisable(model.id)}
          caps={getCaps(`${providerId}/${model.id}`)}
          thinkingSuffix={resolveThinkingSuffix(model.id)}
        />
      );
    });
  }

  if (providerId === "antigravity" || displayModels.length > 10) {
    const g4 = families.filter((f) => f.familyId.startsWith("gemini-4"));
    const g3 = families.filter((f) => f.familyId.startsWith("gemini-3"));
    const cl = families.filter((f) => f.familyId.startsWith("claude"));
    const rest = families.filter(
      (f) => !f.familyId.startsWith("gemini-4") && !f.familyId.startsWith("gemini-3") && !f.familyId.startsWith("claude")
    );
    const seriesGroups = [
      { key: "g4", label: "Dòng Gemini 4 (Neon, Carbon, Argon & Hydrogen)", fams: g4 },
      { key: "g3", label: "Gemini 3.x (Flash & Lite)", fams: g3 },
      { key: "cl", label: "Claude Series (Opus & Sonnet)", fams: cl },
      { key: "other", label: "Các model khác", fams: rest },
    ].filter((g) => g.fams.length > 0);

    if (seriesGroups.length > 1) {
      return (
        <div className="w-full flex flex-col gap-3">
          {seriesGroups.map((sg) => {
            const totalModels = sg.fams.reduce((acc, f) => acc + f.variants.length, 0);
            return (
              <details key={sg.key} open className="group glass-panel rounded-2xl overflow-hidden border border-white/10">
                <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none bg-white/[0.02] hover:bg-white/[0.04] transition-colors">
                  <span className="text-xs font-semibold text-text-main">{sg.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full border border-sky-400/30 bg-sky-400/12 text-sky-300 font-mono text-[10px] tabular-nums">
                      {sg.fams.length} họ / {totalModels} model
                    </span>
                    <span className="material-symbols-outlined text-[16px] text-text-muted transition-transform group-open:rotate-180">
                      expand_more
                    </span>
                  </div>
                </summary>
                <div className="p-3.5 grid grid-cols-1 lg:grid-cols-2 gap-3 border-t border-white/[0.08]">
                  {sg.fams.map(renderFam)}
                </div>
              </details>
            );
          })}
        </div>
      );
    }
  }

  return <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-3">{families.map(renderFam)}</div>;
}

ModelSeriesGroupList.propTypes = {
  providerId: PropTypes.string.isRequired,
  providerStorageAlias: PropTypes.string.isRequired,
  providerDisplayAlias: PropTypes.string.isRequired,
  displayModels: PropTypes.array.isRequired,
  modelAliases: PropTypes.object.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onSetAlias: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  modelTestResults: PropTypes.object.isRequired,
  onTest: PropTypes.func,
  testingModelIds: PropTypes.object.isRequired,
  onDisable: PropTypes.func.isRequired,
  getCaps: PropTypes.func.isRequired,
  resolveThinkingSuffix: PropTypes.func.isRequired,
};
