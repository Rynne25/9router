"use client";

import PropTypes from "prop-types";

export function ProviderTestResultsView({ results }) {
  if (results.error && !results.results) {
    return (
      <div className="text-center py-6">
        <span className="material-symbols-outlined text-rose-400 text-[32px] mb-2 block">
          error
        </span>
        <p className="text-sm text-rose-300">{results.error}</p>
      </div>
    );
  }

  const { summary, mode } = results;
  const items = results.results || [];
  const modeLabel =
    {
      oauth: "OAuth",
      free: "Miễn phí",
      apikey: "API Key",
      provider: "Nhà cung cấp",
      all: "Tất cả",
    }[mode] || mode;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-xs mb-1 sm:gap-2.5">
          <span className="text-text-muted font-medium">Kiểm tra {modeLabel}</span>
          <span className="px-2.5 py-0.5 rounded-full border border-emerald-400/30 bg-emerald-400/12 text-emerald-300 font-medium tabular-nums">
            {summary.passed} thành công
          </span>
          {summary.failed > 0 && (
            <span className="px-2.5 py-0.5 rounded-full border border-rose-400/30 bg-rose-400/12 text-rose-300 font-medium tabular-nums">
              {summary.failed} thất bại
            </span>
          )}
          <span className="text-text-muted font-mono tabular-nums sm:ml-auto">
            {summary.total} đã kiểm tra
          </span>
        </div>
      )}
      {items.map((r, i) => (
        <div
          key={r.connectionId || i}
          className="glass-well flex min-w-0 flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:flex-nowrap"
        >
          <span
            className={`material-symbols-outlined text-[17px] ${r.valid ? "text-emerald-400" : "text-rose-400"}`}
          >
            {r.valid ? "check_circle" : "error"}
          </span>
          <div className="min-w-0 flex-[1_1_160px]">
            <span className="block truncate font-medium text-text-main sm:inline">
              {r.connectionName}
            </span>
            <span className="block truncate text-text-muted sm:ml-1.5 sm:inline">
              ({r.provider})
            </span>
          </div>
          {r.latencyMs !== undefined && (
            <span className="shrink-0 text-text-muted font-mono tabular-nums">
              {r.latencyMs}ms
            </span>
          )}
          <span
            className={`shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
              r.valid
                ? "border-emerald-400/30 bg-emerald-400/12 text-emerald-300"
                : "border-rose-400/30 bg-rose-400/12 text-rose-300"
            }`}
          >
            {r.valid ? "Hợp lệ" : r.diagnosis?.type || "Lỗi"}
          </span>
        </div>
      ))}
      {items.length === 0 && (
        <div className="text-center py-6 text-text-muted text-sm">
          Không có kết nối đang hoạt động nào trong nhóm này.
        </div>
      )}
    </div>
  );
}

ProviderTestResultsView.propTypes = {
  results: PropTypes.shape({
    mode: PropTypes.string,
    results: PropTypes.array,
    summary: PropTypes.shape({
      total: PropTypes.number,
      passed: PropTypes.number,
      failed: PropTypes.number,
    }),
    error: PropTypes.string,
  }).isRequired,
};

export default function ProviderTestResultsModal({ results, onClose }) {
  if (!results) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[6vh] sm:pt-[10vh]"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-md" />
      <div
        className="glass-panel-elevated relative rounded-2xl w-full max-w-[600px] max-h-[86vh] sm:max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0b1224]/85 backdrop-blur-xl rounded-t-2xl">
          <h3 className="text-sm font-semibold text-text-main">Kết quả kiểm tra kết nối</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 text-text-muted hover:text-text-main transition-colors cursor-pointer"
            aria-label="Đóng kết quả kiểm tra"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
        <div className="p-5">
          <ProviderTestResultsView results={results} />
        </div>
      </div>
    </div>
  );
}

ProviderTestResultsModal.propTypes = {
  results: PropTypes.object,
  onClose: PropTypes.func.isRequired,
};
