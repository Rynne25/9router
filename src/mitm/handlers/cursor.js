const { log } = require("../logger");
const { appendBridgeEvent } = require("../dbReader");

/**
 * Cursor MITM handler — interception not implemented yet.
 * Fail-safe: forward to the real upstream natively so Cursor keeps working
 * instead of surfacing a 501. Falls back to 501 only when no passthrough is provided.
 */
async function intercept(req, res, bodyBuffer, mappedModel, passthrough) {
  if (typeof passthrough === "function" && !res.headersSent && !res.destroyed && !res.writableEnded) {
    log(`⚡ [Fail-Safe] [cursor] interception not implemented → direct passthrough (${req.url})`);
    appendBridgeEvent({
      type: "failsafe-unsupported",
      tool: "cursor",
      status: null,
      model: null,
      mappedModel: mappedModel || null,
      reason: "cursor-intercept-not-implemented",
    });
    await passthrough(req, res, bodyBuffer);
    return;
  }
  res.writeHead(501, { "Content-Type": "application/json" });
  res.end(JSON.stringify({
    error: {
      message: "Cursor MITM support is coming soon.",
      type: "not_implemented"
    }
  }));
}

module.exports = { intercept };
