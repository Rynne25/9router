import { memo } from "react";
import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";

const ModelRow = memo(function ModelRow({ model, fullModel, alias, copied, onCopy, testStatus, isCustom, isFree, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const borderColor = testStatus === "ok"
    ? "border-emerald-400/40"
    : testStatus === "error"
      ? "border-rose-400/40"
      : "border-white/10 hover:border-sky-400/35";

  const iconColor = testStatus === "ok"
    ? "#a855f7"
    : testStatus === "error"
      ? "#FB7185"
      : undefined;

  return (
    <div className={`glass-well group w-full sm:w-auto min-w-0 max-w-full rounded-xl border px-3 py-2 ${borderColor} transition-all`}>
      <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
        <span
          className="material-symbols-outlined shrink-0 text-base mt-0.5 sm:mt-0 text-sky-400"
          style={iconColor ? { color: iconColor } : undefined}
        >
          {testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <code className="w-fit max-w-full break-all rounded-md bg-white/[0.04] px-1.5 py-0.5 font-mono text-xs text-text-main sm:max-w-[360px] sm:truncate">{displayModel}</code>
          <span className="flex min-w-0 items-center text-[10px] gap-1 pl-1">
            {model.name && <span className="break-all sm:truncate italic text-text-muted">{model.name}</span>}
            <CapacityBadges caps={caps} colorOverride="text-text-muted" size={12} />
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={onTest || undefined}
              disabled={isTesting || !onTest}
              title={onTest ? "Test model này" : "Cần kết nối ít nhất 1 tài khoản để test"}
              aria-label={`Kiểm tra model ${displayModel}`}
              className={`rounded-lg p-1 transition-colors ${
                onTest
                  ? "text-text-muted hover:bg-white/10 hover:text-sky-300 cursor-pointer"
                  : "text-text-muted/40 cursor-not-allowed"
              }`}
            >
              <span
                className="material-symbols-outlined text-sm"
                style={isTesting ? { animation: "spin 1s linear infinite" } : undefined}
              >
                {isTesting ? "progress_activity" : "science"}
              </span>
            </button>
          </div>
          <div className="relative shrink-0 group/btn">
            <button
              type="button"
              onClick={() => onCopy(displayModel, `model-${model.id}`)}
              title="Sao chép mã model"
              aria-label={`Sao chép model ${displayModel}`}
              className="rounded-lg p-1 text-text-muted hover:bg-white/10 hover:text-sky-300"
            >
              <span className="material-symbols-outlined text-sm">
                {copied === `model-${model.id}` ? "check" : "content_copy"}
              </span>
            </button>
          </div>
          {isFree && <span className="text-[11px] font-medium text-emerald-300 bg-emerald-400/12 border border-emerald-400/25 px-1.5 py-0.5 rounded-full">Miễn phí</span>}
          {isCustom ? (
            <button
              type="button"
              onClick={onDeleteAlias}
              className="rounded-lg p-1 text-text-muted opacity-100 transition-opacity hover:bg-rose-500/15 hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100"
              title="Xóa model tùy chỉnh"
              aria-label={`Xóa model tùy chỉnh ${displayModel}`}
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          ) : onDisable ? (
            <button
              type="button"
              onClick={onDisable}
              className="rounded-lg p-1 text-text-muted opacity-100 transition-opacity hover:bg-rose-500/15 hover:text-rose-400 sm:opacity-0 sm:group-hover:opacity-100"
              title="Tắt model này"
              aria-label={`Tắt model ${displayModel}`}
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
});

export default ModelRow;

ModelRow.propTypes = {
  model: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string,
  }).isRequired,
  fullModel: PropTypes.string.isRequired,
  alias: PropTypes.string,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  thinkingSuffix: PropTypes.string,
};
