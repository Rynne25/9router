import fs from "fs";
import os from "os";
import path from "path";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_RING_EVENTS = 500;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const VALID_PERIODS = new Set(["today", "24h", "7d", "30d", "60d", "all"]);

let ringBuffer = [];
let loaded = false;
let loadedDir = null;
const pendingInFlight = new Set();

function resolveDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "9router");
  }
  return path.join(os.homedir(), ".9router");
}

function getPaths() {
  const dir = path.join(resolveDataDir(), "token-saver");
  return {
    dir,
    eventsFile: path.join(dir, "events.jsonl"),
    rotatedFile: path.join(dir, "events.jsonl.1"),
  };
}

function ensureLoaded() {
  const { dir, eventsFile, rotatedFile } = getPaths();
  if (loaded && loadedDir === dir) return;

  const events = [];
  const byEventId = new Map();
  const tailLineCounts = new Map();
  const tailLines = [];

  const applyUsagePatch = (patch) => {
    const target = patch?.eventId ? byEventId.get(patch.eventId) : null;
    if (!target) return;
    if (typeof patch.completionTokens === "number") target.completionTokens = patch.completionTokens;
    if (typeof patch.outputTokensSaved === "number") target.outputTokensSaved = patch.outputTokensSaved;
    if (typeof patch.cavemanOutputSaved === "number") target.cavemanOutputSaved = patch.cavemanOutputSaved;
    if (typeof patch.ponytailOutputSaved === "number") target.ponytailOutputSaved = patch.ponytailOutputSaved;
  };

  for (const file of [rotatedFile, eventsFile]) {
    try {
      if (!fs.existsSync(file)) continue;
      const lines = fs.readFileSync(file, "utf8").split("\n");
      for (const line of lines) {
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed?.op === "usagePatch") {
            applyUsagePatch(parsed);
            continue;
          }
          events.push(parsed);
          if (parsed?.eventId) byEventId.set(parsed.eventId, parsed);
          if (file === eventsFile) {
            tailLines.push(line);
          }
        } catch { /* skip corrupt line */ }
      }
    } catch { /* ignore read errors */ }
  }

  if (pendingInFlight.size > 0) {
    const recentTail = tailLines.slice(-pendingInFlight.size * 2);
    for (const line of recentTail) {
      tailLineCounts.set(line, (tailLineCounts.get(line) || 0) + 1);
    }
    for (const pending of pendingInFlight) {
      const countOnDisk = tailLineCounts.get(pending.rawLine) || 0;
      if (countOnDisk > 0) {
        tailLineCounts.set(pending.rawLine, countOnDisk - 1);
      } else {
        events.push(pending.entry);
      }
    }
  }

  events.sort((a, b) => (a?.ts || 0) - (b?.ts || 0));
  ringBuffer = events.slice(-MAX_RING_EVENTS);
  loaded = true;
  loadedDir = dir;
}

/**
 * Append a token-saver telemetry event without throwing or blocking request paths.
 * @param {object} event
 */
export function appendTokenSaverEvent(event) {
  try {
    if (!event || typeof event !== "object") return;
    const { dir, eventsFile, rotatedFile } = getPaths();
    const entry = { ...event, ts: event.ts || Date.now() };
    const rawLine = JSON.stringify(entry);

    if (loaded && loadedDir === dir) {
      ringBuffer.push(entry);
      if (ringBuffer.length > MAX_RING_EVENTS) {
        ringBuffer.splice(0, ringBuffer.length - MAX_RING_EVENTS);
      }
    }

    if (!fs.existsSync(/* turbopackIgnore: true */ dir)) {
      fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
    }

    try {
      const stat = fs.statSync(/* turbopackIgnore: true */ eventsFile);
      if (stat.size >= MAX_FILE_BYTES) {
        fs.renameSync(/* turbopackIgnore: true */ eventsFile, rotatedFile);
      }
    } catch { /* file does not exist yet */ }

    const pendingRecord = { entry, rawLine };
    if (!loaded || loadedDir !== dir) {
      pendingInFlight.add(pendingRecord);
    }

    fs.appendFile(eventsFile, `${rawLine}\n`, () => {
      pendingInFlight.delete(pendingRecord);
    });
  } catch { /* fire-and-forget */ }
}

/**
 * Read buffered token-saver events (lazy-loaded from disk on first call).
 * @param {object} [options]
 * @param {number|null} [options.sinceMs=null]
 * @param {number|null} [options.limit=null]
 * @returns {Array<object>}
 */
export function readTokenSaverEvents({ sinceMs = null, limit = null } = {}) {
  ensureLoaded();
  let result = sinceMs != null
    ? ringBuffer.filter((ev) => (ev?.ts || 0) >= sinceMs)
    : [...ringBuffer];

  if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
    result = result.slice(-Math.floor(limit));
  }
  return result;
}

function getPeriodCutoffMs(period, now) {
  switch (period) {
    case "today": {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    case "24h":
      return now - DAY_MS;
    case "7d":
      return now - 7 * DAY_MS;
    case "30d":
      return now - 30 * DAY_MS;
    case "60d":
      return now - 60 * DAY_MS;
    case "all":
    default:
      return 0;
  }
}

function formatHourLabel(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:00`;
}

function formatDayLabel(ts) {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function buildTimelineBuckets(period, filteredEvents, now) {
  const isHourly = period === "today" || period === "24h";
  const buckets = new Map();

  if (isHourly) {
    const endHour = new Date(now);
    endHour.setMinutes(0, 0, 0);
    const endTs = endHour.getTime();

    let startTs;
    if (period === "today") {
      const startDay = new Date(now);
      startDay.setHours(0, 0, 0, 0);
      startTs = startDay.getTime();
    } else {
      startTs = endTs - 23 * HOUR_MS;
    }

    for (let ts = startTs; ts <= endTs; ts += HOUR_MS) {
      buckets.set(ts, {
        label: formatHourLabel(ts),
        ts,
        tokensSaved: 0,
        requests: 0,
        compressedRequests: 0,
      });
    }

    for (const ev of filteredEvents) {
      const d = new Date(ev.ts || now);
      d.setMinutes(0, 0, 0);
      const bucketTs = d.getTime();
      const bucket = buckets.get(bucketTs);
      if (bucket) {
        bucket.requests += 1;
        if ((ev.tokensSaved || 0) > 0 || (ev.bytesSaved || 0) > 0) {
          bucket.compressedRequests += 1;
          bucket.tokensSaved += ev.tokensSaved || 0;
        }
      }
    }
    return [...buckets.values()];
  }

  const endDay = new Date(now);
  endDay.setHours(0, 0, 0, 0);
  const endTs = endDay.getTime();

  let dayCount = 7;
  if (period === "30d") dayCount = 30;
  else if (period === "60d") dayCount = 60;
  else if (period === "all") {
    if (filteredEvents.length > 0) {
      const firstDay = new Date(filteredEvents[0].ts || now);
      firstDay.setHours(0, 0, 0, 0);
      const spanDays = Math.floor((endTs - firstDay.getTime()) / DAY_MS) + 1;
      dayCount = Math.min(90, Math.max(7, spanDays));
    } else {
      dayCount = 7;
    }
  }

  const startTs = endTs - (dayCount - 1) * DAY_MS;
  for (let ts = startTs; ts <= endTs; ts += DAY_MS) {
    buckets.set(ts, {
      label: formatDayLabel(ts),
      ts,
      tokensSaved: 0,
      requests: 0,
      compressedRequests: 0,
    });
  }

  for (const ev of filteredEvents) {
    const d = new Date(ev.ts || now);
    d.setHours(0, 0, 0, 0);
    const bucketTs = d.getTime();
    const bucket = buckets.get(bucketTs);
    if (bucket) {
      bucket.requests += 1;
      if ((ev.tokensSaved || 0) > 0 || (ev.bytesSaved || 0) > 0) {
        bucket.compressedRequests += 1;
        bucket.tokensSaved += ev.tokensSaved || 0;
      }
    }
  }

  return [...buckets.values()];
}

/**
 * Aggregate token-saver telemetry events for a given period.
 * @param {Array<object>} events
 * @param {object} [options]
 * @param {string} [options.period="7d"]
 * @param {number} [options.recentLimit=40]
 * @returns {object}
 */
export function computeTokenSaverStats(events, { period = "7d", recentLimit = 40 } = {}) {
  const safePeriod = VALID_PERIODS.has(period) ? period : "7d";
  const safeRecentLimit = Number.isFinite(Number(recentLimit)) && Number(recentLimit) > 0
    ? Math.floor(Number(recentLimit))
    : 40;
  const now = Date.now();
  const cutoffMs = getPeriodCutoffMs(safePeriod, now);

  const list = Array.isArray(events) ? events : [];
  const filtered = list
    .filter((ev) => ev && typeof ev === "object" && (cutoffMs === 0 || (ev.ts || 0) >= cutoffMs))
    .sort((a, b) => (a.ts || 0) - (b.ts || 0));

  let requests = 0;
  let compressedRequests = 0;
  let outputCompressedRequests = 0;
  let tokensBeforeEst = 0;
  let tokensAfterEst = 0;
  let tokensSaved = 0;
  let outputTokensSavedEst = 0;
  let bytesSaved = 0;
  let compressedTokensBefore = 0;
  let compressedSavedPctSum = 0;
  let compressedSavedPctCount = 0;
  let totalCompressMs = 0;

  const diagnostics = {
    headroomSmartSkipped: 0,
    headroomPhantomCount: 0,
    epochCompactions: 0,
    thoughtPrunedCount: 0,
    fileDedupHits: 0,
    shortSkipped: 0,
  };

  const byLayer = {
    compact: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    rtk: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    jsonMin: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    toolSchema: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    toon: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    dedup: { hits: 0, simhashHits: 0, fileDedupHits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    headroom: { hits: 0, requests: 0, tokensSaved: 0, bytesSaved: 0 },
    pxpipe: { hits: 0, requests: 0, tokensSaved: 0 },
    caveman: { requests: 0, outputTokensSaved: 0 },
    ponytail: { requests: 0, outputTokensSaved: 0 },
  };

  for (const ev of filtered) {
    requests += 1;
    const evTokensSaved = Math.max(0, Number(ev.tokensSaved) || 0);
    const evOutputSaved = Math.max(0, Number(ev.outputTokensSaved) || 0);
    const evBytesSaved = Math.max(0, Number(ev.bytesSaved) || 0);
    const evTokensBefore = Math.max(0, Number(ev.tokensBeforeEst) || 0);
    const evTokensAfter = ev.tokensAfterEst != null
      ? Math.max(0, Number(ev.tokensAfterEst) || 0)
      : Math.max(0, evTokensBefore - evTokensSaved);

    tokensBeforeEst += evTokensBefore;
    tokensAfterEst += evTokensAfter;
    tokensSaved += evTokensSaved;
    outputTokensSavedEst += evOutputSaved;
    bytesSaved += evBytesSaved;
    totalCompressMs += Math.max(0, Number(ev.compressMs) || 0);

    if (evTokensSaved > 0 || evBytesSaved > 0) {
      compressedRequests += 1;
      compressedTokensBefore += evTokensBefore;
      if (typeof ev.savedPct === "number" && Number.isFinite(ev.savedPct)) {
        compressedSavedPctSum += ev.savedPct;
        compressedSavedPctCount += 1;
      }
    }

    const cavemanActive = Boolean(ev.caveman?.active);
    const ponytailActive = Boolean(ev.ponytail?.active);
    if (cavemanActive || ponytailActive) {
      outputCompressedRequests += 1;
    }
    if (cavemanActive) {
      byLayer.caveman.requests += 1;
      byLayer.caveman.outputTokensSaved += Math.max(0, Number(ev.cavemanOutputSaved) || (ponytailActive ? Math.round(evOutputSaved * 0.7) : evOutputSaved));
    }
    if (ponytailActive) {
      byLayer.ponytail.requests += 1;
      byLayer.ponytail.outputTokensSaved += Math.max(0, Number(ev.ponytailOutputSaved) || (cavemanActive ? Math.round(evOutputSaved * 0.3) : evOutputSaved));
    }

    if (ev.headroom?.smartSkipped) diagnostics.headroomSmartSkipped += 1;
    if (ev.headroom?.phantom) diagnostics.headroomPhantomCount += 1;
    if ((ev.compact?.tokensSaved || 0) > 0 || (ev.compact?.thoughtPruned || 0) > 0 || (ev.compact?.foldedTurns || 0) > 0) {
      diagnostics.epochCompactions += 1;
      diagnostics.thoughtPrunedCount += Number(ev.compact?.thoughtPruned) || 0;
    }
    if (ev.dedup?.fileDedupHits) diagnostics.fileDedupHits += Number(ev.dedup.fileDedupHits) || 0;
    if (ev.shortSkipReason) diagnostics.shortSkipped += 1;

    const compactHits = Number(ev.compact?.hits) || 0;
    const compactTokens = Math.max(0, Number(ev.compact?.tokensSaved) || 0);
    const compactBytes = Math.max(0, Number(ev.compact?.bytesSaved) || 0);
    if (compactHits > 0 || compactTokens > 0 || compactBytes > 0) {
      byLayer.compact.requests += 1;
      byLayer.compact.hits += compactHits;
      byLayer.compact.tokensSaved += compactTokens;
      byLayer.compact.bytesSaved += compactBytes;
    }

    const jsonHits = Number(ev.jsonMin?.hits) || 0;
    const jsonTokens = Math.max(0, Number(ev.jsonMin?.tokensSaved) || 0);
    const jsonBytes = Math.max(0, Number(ev.jsonMin?.bytesSaved) || 0);
    if (jsonHits > 0 || jsonTokens > 0 || jsonBytes > 0) {
      byLayer.jsonMin.requests += 1;
      byLayer.jsonMin.hits += jsonHits;
      byLayer.jsonMin.tokensSaved += jsonTokens;
      byLayer.jsonMin.bytesSaved += jsonBytes;
    }

    const toolSchemaHits = Number(ev.toolSchema?.hits) || 0;
    const toolSchemaTokens = Math.max(0, Number(ev.toolSchema?.tokensSaved) || 0);
    const toolSchemaBytes = Math.max(0, Number(ev.toolSchema?.bytesSaved) || 0);
    if (toolSchemaHits > 0 || toolSchemaTokens > 0 || toolSchemaBytes > 0) {
      byLayer.toolSchema.requests += 1;
      byLayer.toolSchema.hits += toolSchemaHits;
      byLayer.toolSchema.tokensSaved += toolSchemaTokens;
      byLayer.toolSchema.bytesSaved += toolSchemaBytes;
    }

    const rtkHits = Number(ev.rtk?.hits) || 0;
    const rtkTokens = Math.max(0, Number(ev.rtk?.tokensSaved) || 0);
    const rtkBytes = Math.max(0, Number(ev.rtk?.bytesSaved) || 0);
    if (rtkHits > 0 || rtkTokens > 0 || rtkBytes > 0) {
      byLayer.rtk.requests += 1;
      byLayer.rtk.hits += rtkHits;
      byLayer.rtk.tokensSaved += rtkTokens;
      byLayer.rtk.bytesSaved += rtkBytes;
    }

    const toonHits = Number(ev.toon?.hits) || 0;
    const toonTokens = Math.max(0, Number(ev.toon?.tokensSaved) || 0);
    const toonBytes = Math.max(0, Number(ev.toon?.bytesSaved) || 0);
    if (toonHits > 0 || toonTokens > 0 || toonBytes > 0) {
      byLayer.toon.requests += 1;
      byLayer.toon.hits += toonHits;
      byLayer.toon.tokensSaved += toonTokens;
      byLayer.toon.bytesSaved += toonBytes;
    }

    const dedupHits = Number(ev.dedup?.hits) || 0;
    const dedupSimhashHits = Number(ev.dedup?.simhashHits) || 0;
    const dedupFileHits = Number(ev.dedup?.fileDedupHits) || 0;
    const dedupTokens = Math.max(0, Number(ev.dedup?.tokensSaved) || 0);
    const dedupBytes = Math.max(0, Number(ev.dedup?.bytesSaved) || 0);
    if (dedupHits > 0 || dedupTokens > 0 || dedupBytes > 0) {
      byLayer.dedup.requests += 1;
      byLayer.dedup.hits += dedupHits;
      byLayer.dedup.simhashHits += dedupSimhashHits;
      byLayer.dedup.fileDedupHits += dedupFileHits;
      byLayer.dedup.tokensSaved += dedupTokens;
      byLayer.dedup.bytesSaved += dedupBytes;
    }

    const headroomHits = Number(ev.headroom?.hits) || 0;
    const headroomTokens = Math.max(0, Number(ev.headroom?.tokensSaved) || 0);
    const headroomBytes = Math.max(0, Number(ev.headroom?.bytesSaved) || 0);
    if (headroomHits > 0 || headroomTokens > 0 || headroomBytes > 0) {
      byLayer.headroom.requests += 1;
      byLayer.headroom.hits += headroomHits > 0 ? headroomHits : 1;
      byLayer.headroom.tokensSaved += headroomTokens;
      byLayer.headroom.bytesSaved += headroomBytes;
    }

    const pxpipeTokens = Math.max(0, Number(ev.pxpipe?.tokensSaved) || 0);
    const pxpipeImages = Number(ev.pxpipe?.imageCount) || 0;
    const pxpipeHits = Number(ev.pxpipe?.hits) || pxpipeImages || (ev.pxpipe?.applied ? 1 : 0);
    if (ev.pxpipe?.applied || pxpipeHits > 0 || pxpipeTokens > 0) {
      byLayer.pxpipe.requests += 1;
      byLayer.pxpipe.hits += pxpipeHits;
      byLayer.pxpipe.tokensSaved += pxpipeTokens;
    }
  }

  const hitRatePct = requests > 0 ? +((compressedRequests / requests) * 100).toFixed(1) : 0;
  const avgSavedPct = compressedTokensBefore > 0
    ? +((tokensSaved / compressedTokensBefore) * 100).toFixed(1)
    : (compressedSavedPctCount > 0 ? +(compressedSavedPctSum / compressedSavedPctCount).toFixed(1) : 0);
  const avgCompressMs = requests > 0 ? +(totalCompressMs / requests).toFixed(1) : 0;
  const pagesEquivalent = Math.round(tokensSaved / 400);
  const estUsdSaved = +((tokensSaved / 1_000_000) * 3).toFixed(4);
  const totalEffectiveSaved = tokensSaved + outputTokensSavedEst;
  const estTotalUsdSaved = +(((tokensSaved / 1_000_000) * 3) + ((outputTokensSavedEst / 1_000_000) * 15)).toFixed(4);

  return {
    period: safePeriod,
    totals: {
      requests,
      compressedRequests,
      hitRatePct,
      tokensBeforeEst,
      tokensAfterEst,
      tokensSaved,
      outputTokensSavedEst,
      totalEffectiveSaved,
      bytesSaved,
      avgSavedPct,
      avgCompressMs,
      outputCompressedRequests,
      pagesEquivalent,
      estUsdSaved,
      estTotalUsdSaved,
    },
    byLayer,
    diagnostics,
    timeline: buildTimelineBuckets(safePeriod, filtered, now),
    recent: filtered.slice(-safeRecentLimit).reverse(),
  };
}

/**
 * Load buffered events and return aggregated telemetry stats.
 * @param {object} [options]
 * @param {string} [options.period="7d"]
 * @param {number} [options.recentLimit=40]
 * @returns {object}
 */
export function getTokenSaverStats({ period = "7d", recentLimit = 40 } = {}) {
  const events = readTokenSaverEvents();
  return computeTokenSaverStats(events, { period, recentLimit });
}

/**
 * Patch output token savings onto an existing event (both ringBuffer and events.jsonl).
 */
export function updateTokenSaverEventUsage(eventOrPatch, legacyUsage) {
  try {
    // New usagePatch object: { eventId, completionTokens, outputTokensSaved, cavemanOutputSaved, ponytailOutputSaved }
    if (eventOrPatch && typeof eventOrPatch === "object" && typeof eventOrPatch.eventId === "string") {
      const { eventId, completionTokens, outputTokensSaved, cavemanOutputSaved, ponytailOutputSaved } = eventOrPatch;
      if (!completionTokens || completionTokens <= 0) return;

      const { dir, eventsFile } = getPaths();
      if (loaded && loadedDir === dir) {
        const target = ringBuffer.find((ev) => ev?.eventId === eventId);
        if (target) {
          target.completionTokens = completionTokens;
          if (typeof outputTokensSaved === "number") target.outputTokensSaved = outputTokensSaved;
          if (typeof cavemanOutputSaved === "number") target.cavemanOutputSaved = cavemanOutputSaved;
          if (typeof ponytailOutputSaved === "number") target.ponytailOutputSaved = ponytailOutputSaved;
        }
      }

      if (!fs.existsSync(/* turbopackIgnore: true */ dir)) fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
      const patchLine = JSON.stringify({
        op: "usagePatch",
        eventId,
        completionTokens,
        outputTokensSaved: outputTokensSaved || 0,
        cavemanOutputSaved: cavemanOutputSaved || 0,
        ponytailOutputSaved: ponytailOutputSaved || 0,
      });
      fs.appendFile(eventsFile, `${patchLine}\n`, () => {});
      return;
    }

    // Legacy object reference signature fallback
    if (!eventOrPatch || !legacyUsage) return;
    const completion = Number(legacyUsage.completion_tokens || legacyUsage.output_tokens || 0);
    if (!completion || completion <= 0) return;
    eventOrPatch.completionTokens = completion;
    let outputTokensSaved = 0;
    if (eventOrPatch.caveman?.active) {
      outputTokensSaved += Math.round(completion * (eventOrPatch.caveman.level === "ultra" ? 1.4 : 0.85));
    }
    if (eventOrPatch.ponytail?.active) {
      outputTokensSaved += Math.round(completion * 0.25);
    }
    if (outputTokensSaved > 0) eventOrPatch.outputTokensSaved = outputTokensSaved;
  } catch { /* fail-open */ }
}

export function clearTokenSaverEventsForTest() {
  ringBuffer = [];
  pendingInFlight.clear();
  loaded = false;
  loadedDir = null;
  const { eventsFile, rotatedFile } = getPaths();
  for (const file of [eventsFile, rotatedFile]) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch { /* ignore */ }
  }
}
