/**
 * Process-wide active SSE / chat stream counter used by `/api/health`
 * and Blue/Green Graceful Drain during fast-deploy or 1-Click Update.
 */

const STALE_STREAM_TTL_MS = 30 * 60 * 1000;
const REAPER_INTERVAL_MS = 5 * 60 * 1000;

const state = (globalThis.__ninerouterActiveStreams ??= {
  active: new Map(),
  nextId: 1,
  totalStarted: 0,
  reaped: 0,
  reaperTimer: null,
});

if (!(state.active instanceof Map)) {
  state.active = new Map();
  state.nextId = state.nextId || 1;
  state.reaped = state.reaped || 0;
}

export function reapStaleStreams(now = Date.now(), ttlMs = STALE_STREAM_TTL_MS) {
  let reaped = 0;
  for (const [id, startedAt] of state.active.entries()) {
    if (now - startedAt >= ttlMs) {
      state.active.delete(id);
      reaped += 1;
    }
  }
  if (reaped > 0) {
    state.reaped = (state.reaped || 0) + reaped;
  }
  return reaped;
}

function ensureReaperTimer() {
  if (state.reaperTimer) return;
  state.reaperTimer = setInterval(() => {
    reapStaleStreams();
  }, REAPER_INTERVAL_MS);
  state.reaperTimer?.unref?.();
}

export function beginActiveStream(startedAt = Date.now()) {
  ensureReaperTimer();
  const id = state.nextId++;
  state.active.set(id, startedAt);
  state.totalStarted = (state.totalStarted || 0) + 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    state.active.delete(id);
  };
}

export function getActiveStreamCount() {
  reapStaleStreams();
  return state.active.size;
}

/**
 * Wraps a streaming Response so the active stream counter stays incremented
 * until the response body finishes, errors, or is cancelled by the client.
 */
export function trackStreamingResponse(response) {
  if (!response || !response.body || typeof response.body.getReader !== "function") {
    return response;
  }
  const ct = response.headers?.get?.("content-type") || "";
  if (!ct.includes("text/event-stream")) {
    return response;
  }

  const release = beginActiveStream();
  const reader = response.body.getReader();
  const trackedBody = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          release();
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        release();
        controller.error(err);
      }
    },
    cancel(reason) {
      release();
      return reader.cancel(reason).catch(() => {});
    },
  });

  return new Response(trackedBody, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
