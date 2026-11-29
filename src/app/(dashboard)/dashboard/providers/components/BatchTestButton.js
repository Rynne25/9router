"use client";

import PropTypes from "prop-types";

export default function BatchTestButton({
  mode,
  testingMode,
  onTest,
  label = "Kiểm tra tất cả",
}) {
  const isTesting = testingMode === mode;
  return (
    <button
      type="button"
      onClick={() => onTest(mode)}
      disabled={!!testingMode}
      className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-all cursor-pointer sm:w-auto sm:py-1.5 ${
        isTesting
          ? "border-sky-400/45 bg-sky-400/15 text-sky-300 animate-pulse"
          : "glass-well text-text-muted hover:text-sky-300 hover:border-sky-400/40"
      }`}
      title={`Kiểm tra tất cả kết nối ${label}`}
      aria-label={`Kiểm tra tất cả kết nối ${label}`}
    >
      <span
        className={`material-symbols-outlined text-[15px]${isTesting ? " animate-spin" : ""}`}
      >
        {isTesting ? "progress_activity" : "play_arrow"}
      </span>
      <span>{isTesting ? "Đang kiểm tra..." : "Kiểm tra tất cả"}</span>
    </button>
  );
}

BatchTestButton.propTypes = {
  mode: PropTypes.string.isRequired,
  testingMode: PropTypes.string,
  onTest: PropTypes.func.isRequired,
  label: PropTypes.string,
};
