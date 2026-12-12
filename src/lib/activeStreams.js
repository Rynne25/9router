/**
 * Process-wide active SSE / chat stream counter used by `/api/health`
 * and Blue/Green Graceful Drain during fast-deploy or 1-Click Update.
 */

const state = (globalThis.__ninerouterActiveStreams ??= {
  count: 0,
  totalStarted: 0,
});

export function beginActiveStream() {
  state.count += 1;
  state.totalStarted += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    state.count = Math.max(0, state.count - 1);
  };
}

export function getActiveStreamCount() {
  return Math.max(0, state.count);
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
