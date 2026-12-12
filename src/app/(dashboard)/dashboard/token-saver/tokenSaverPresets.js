export const WORKBENCH_TABS = [
  { id: "stage-config", label: "Tinh chỉnh", icon: "tune" },
  { id: "sandbox", label: "X-Ray Sandbox", icon: "science" },
  { id: "aux-plugins", label: "Phụ trợ", icon: "extension" },
  { id: "live-log", label: "Nhật ký", icon: "receipt_long" },
];

export const AUX_SUB_TABS = [
  { id: "customPrompt", label: "Prompt riêng", icon: "edit_note" },
  { id: "claudeCache", label: "Bộ đệm Claude", icon: "cached" },
  { id: "plugins", label: "Plugins Antigravity", icon: "extension" },
];

export const TOOL_DEDUP_MODES = [
  {
    id: "cache-safe",
    label: "Giữ Cache (Cache-Safe)",
    desc: "Giữ nguyên lần đọc đầu tiên để bảo toàn Prompt Cache prefix; thay thế các lần lặp sau bằng tham chiếu SHA-256.",
  },
  {
    id: "recency",
    label: "Ưu tiên mới nhất (Recency)",
    desc: "Giữ kết quả mới nhất ở cuối hội thoại; thay thế các bản trùng lặp cũ hơn bằng tham chiếu.",
  },
];

export const SMART_PRESETS = [
  {
    id: "balanced",
    label: "Cân bằng & Giữ Cache",
    badge: "Khuyên dùng",
    icon: "balance",
    desc: "Bật trọn bộ tầng 1 (RTK + JSON Min + TOON + Dedup Cache-Safe + Epoch Fold) + Caveman Full + Ponytail Full.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "cache-safe",
      cavemanEnabled: true,
      cavemanLevel: "full",
      ponytailEnabled: true,
      ponytailLevel: "full",
    },
  },
  {
    id: "max",
    label: "Tiết kiệm tối đa",
    badge: "Nén sâu nhất",
    icon: "local_fire_department",
    desc: "Dedup Recency + Caveman Ultra + Ponytail Full — triệt tiêu tối đa chi phí token.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "recency",
      cavemanEnabled: true,
      cavemanLevel: "ultra",
      ponytailEnabled: true,
      ponytailLevel: "full",
    },
  },
  {
    id: "lossless",
    label: "An toàn tuyệt đối",
    badge: "0% đổi văn phong",
    icon: "verified_user",
    desc: "Chỉ bật RTK + TOON + Tool Dedup (Cache-Safe), tắt hoàn toàn Caveman & Ponytail.",
    patch: {
      rtkEnabled: true,
      toonEnabled: true,
      toolDedupEnabled: true,
      toolDedupMode: "cache-safe",
      cavemanEnabled: false,
      ponytailEnabled: false,
    },
  },
];

export const RTK_FILTERS = [
  { id: "git", label: "Git", desc: "Nén git diff, status, log và metadata commit" },
  { id: "tests", label: "Pytest / Cargo / Go", desc: "Thu gọn trace và danh sách test pass dài" },
  { id: "types", label: "TS / Mypy / Ruff", desc: "Lọc cảnh báo lặp của typecheck và linter" },
  { id: "logs", label: "Terminal Logs", desc: "Loại bỏ mã màu ANSI và các dòng lặp thừa" },
];

export const DEFAULT_RTK_FILTERS = {
  git: true,
  tests: true,
  types: true,
  logs: true,
};

export const PLUGIN_FALLBACK_DESC = {
  "agy-dart": "Bộ tối ưu ngữ cảnh & token cho Antigravity trên Node >= 22.16 (thay thế agy-fast & context-mode).",
  "agy-fast": "Plugin tăng tốc & nén ngữ cảnh Antigravity tương thích Node >= 20.",
  "context-mode": "Nén và cô đọng context window cho Antigravity IDE.",
  codegraph: "MCP Server lập chỉ mục đồ thị mã nguồn giúp giảm đọc file dư thừa.",
  "codebase-memory-mcp": "MCP Server bộ nhớ codebase dạng đồ thị hiệu năng cao.",
  mcptoon: "Cổng MCP nén payload JSON sang định dạng TOON (yêu cầu Python).",
};

export const CAVEMAN_SAMPLES = {
  lite: "Lỗi nằm tại `handleChatCore`: thiếu kiểm tra `body.messages`. Thêm guard `if (!Array.isArray(body.messages)) return null;` trước bước dịch.",
  full: "`handleChatCore` thiếu check `body.messages`. Thêm `if (!Array.isArray(body.messages)) return null;` trước translate.",
  ultra: "`handleChatCore`: guard `Array.isArray(body.messages)` before translate.",
};

export function detectTokenSaverPreset(cfg) {
  for (const preset of SMART_PRESETS) {
    const p = preset.patch;
    const matchesCore =
      Boolean(cfg.rtkEnabled) === p.rtkEnabled &&
      Boolean(cfg.toonEnabled) === p.toonEnabled &&
      Boolean(cfg.toolDedupEnabled) === p.toolDedupEnabled &&
      cfg.toolDedupMode === p.toolDedupMode &&
      Boolean(cfg.cavemanEnabled) === p.cavemanEnabled &&
      Boolean(cfg.ponytailEnabled) === p.ponytailEnabled;
    if (!matchesCore) continue;
    if (p.cavemanEnabled && cfg.cavemanLevel !== p.cavemanLevel) continue;
    if (p.ponytailEnabled && cfg.ponytailLevel !== p.ponytailLevel) continue;
    return preset.id;
  }
  return "custom";
}

export function getHeadroomPortLabel(url) {
  try {
    const parsed = new URL(url || "http://localhost:8787");
    const port = parsed.port || (parsed.protocol === "https:" ? "443" : "8787");
    return `:${port}`;
  } catch {
    return ":8787";
  }
}

export function fmtCompact(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function fmtTime(ts) {
  if (!ts) return "—";
  try {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  } catch {
    return "—";
  }
}

export function extractLayerBadges(entry) {
  if (Array.isArray(entry?.appliedLayers) && entry.appliedLayers.length > 0) {
    return entry.appliedLayers.map((l) => String(l).toUpperCase());
  }
  const tags = [];
  if ((entry?.compact?.tokensSaved || 0) > 0 || (entry?.compact?.hits || 0) > 0) tags.push("COMPACT");
  if ((entry?.rtk?.tokensSaved || 0) > 0 || (entry?.rtk?.hits || 0) > 0 || entry?.rtk?.applied) tags.push("RTK");
  if ((entry?.jsonMin?.tokensSaved || 0) > 0 || (entry?.jsonMin?.hits || 0) > 0) tags.push("JSON_MIN");
  if ((entry?.toolSchema?.tokensSaved || 0) > 0 || (entry?.toolSchema?.hits || 0) > 0) tags.push("TOOL_SCHEMA");
  if ((entry?.toon?.tokensSaved || 0) > 0 || (entry?.toon?.hits || 0) > 0 || entry?.toon?.applied) tags.push("TOON");
  if ((entry?.dedup?.tokensSaved || 0) > 0 || (entry?.dedup?.hits || 0) > 0 || entry?.dedup?.applied) tags.push("DEDUP");
  if ((entry?.headroom?.tokensSaved || 0) > 0 || (entry?.headroom?.hits || 0) > 0 || entry?.headroom?.applied) tags.push("HDR");
  if ((entry?.pxpipe?.tokensSaved || 0) > 0 || entry?.pxpipe?.applied) tags.push("PX");
  if (entry?.caveman?.active) tags.push("CAVEMAN");
  if (entry?.ponytail?.active) tags.push("SENIOR");
  return tags;
}

export function normalizeRtkFilters(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_RTK_FILTERS };
  return {
    git: raw.git !== false,
    tests: raw.tests !== false,
    types: raw.types !== false,
    logs: raw.logs !== false,
  };
}
