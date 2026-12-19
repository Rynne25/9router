const http2 = require("http2");
const tls = require("tls");
const { log, err } = require("../logger");
const { REJECT_UNAUTHORIZED } = require("./dnsResolver");

class Http2SessionPool {
  constructor() {
    this.sessions = new Map(); // host -> entry
    this.pingIntervalMs = 30000;
    this.connectTimeoutMs = 10000;
  }

  async getSession(targetHost, targetIP) {
    const existing = this.sessions.get(targetHost);
    if (existing) {
      if (existing.targetIP && targetIP && existing.targetIP !== targetIP) {
        this.evict(targetHost);
      } else {
        if (existing.client && !existing.client.destroyed && !existing.client.closed) {
          existing.lastUsed = Date.now();
          return existing.client;
        }
        if (existing.connectingPromise) {
          return existing.connectingPromise;
        }
      }
    }
    return this._createNewSession(targetHost, targetIP);
  }

  _createNewSession(targetHost, targetIP) {
    let resolveSession, rejectSession;
    const connectingPromise = new Promise((res, rej) => {
      resolveSession = res;
      rejectSession = rej;
    });

    const entry = {
      client: null,
      targetIP,
      connectingPromise,
      rejectConnecting: rejectSession,
      connectTimer: null,
      lastUsed: Date.now(),
      pingTimer: null,
    };
    this.sessions.set(targetHost, entry);

    const clearConnectTimer = () => {
      if (entry.connectTimer) {
        clearTimeout(entry.connectTimer);
        entry.connectTimer = null;
      }
    };

    try {
      const client = http2.connect(`https://${targetHost}`, {
        createConnection: () => tls.connect({
          host: targetIP,
          port: 443,
          servername: targetHost,
          ALPNProtocols: ["h2"],
          rejectUnauthorized: REJECT_UNAUTHORIZED,
        }),
      });
      entry.client = client;

      const detachFromPool = () => {
        clearConnectTimer();
        if (entry.pingTimer) {
          clearInterval(entry.pingTimer);
          entry.pingTimer = null;
        }
        if (this.sessions.get(targetHost) === entry) {
          this.sessions.delete(targetHost);
        }
      };

      const cleanup = () => {
        detachFromPool();
        try { if (!client.destroyed) client.destroy(); } catch {}
      };

      entry.connectTimer = setTimeout(() => {
        if (!entry.connectingPromise) return;
        const timeoutErr = new Error(`HTTP/2 connect timeout (${targetHost})`);
        entry.connectingPromise = null;
        entry.rejectConnecting = null;
        cleanup();
        rejectSession(timeoutErr);
      }, this.connectTimeoutMs);
      if (entry.connectTimer.unref) entry.connectTimer.unref();

      client.once("connect", () => {
        clearConnectTimer();
        entry.client = client;
        entry.connectingPromise = null;
        entry.rejectConnecting = null;
        log(`🔗 [mitm] HTTP/2 session pooled for ${targetHost}`);

        entry.pingTimer = setInterval(() => {
          if (client.destroyed || client.closed) {
            cleanup();
            return;
          }
          try {
            let pongReceived = false;
            const pingTimeout = setTimeout(() => {
              if (!pongReceived) {
                log(`[mitm] HTTP/2 ping timeout (${targetHost}), evicting`);
                cleanup();
              }
            }, 5000);
            if (pingTimeout.unref) pingTimeout.unref();
            client.ping((pingErr) => {
              pongReceived = true;
              clearTimeout(pingTimeout);
              if (pingErr) {
                log(`[mitm] HTTP/2 ping failed (${targetHost}): ${pingErr.message}, evicting`);
                cleanup();
              }
            });
          } catch {
            cleanup();
          }
        }, this.pingIntervalMs);
        if (entry.pingTimer.unref) entry.pingTimer.unref();

        resolveSession(client);
      });

      client.once("error", (e) => {
        err(`[mitm] HTTP/2 session error (${targetHost}): ${e.message}`);
        const pendingReject = entry.connectingPromise ? entry.rejectConnecting : null;
        entry.connectingPromise = null;
        entry.rejectConnecting = null;
        cleanup();
        if (pendingReject) pendingReject(e);
      });

      client.once("goaway", () => {
        log(`[mitm] HTTP/2 session received GOAWAY (${targetHost}) — draining in-flight streams`);
        const pendingReject = entry.connectingPromise ? entry.rejectConnecting : null;
        entry.connectingPromise = null;
        entry.rejectConnecting = null;
        detachFromPool();
        if (pendingReject) pendingReject(new Error(`HTTP/2 session received GOAWAY (${targetHost})`));
        // Gracefully close so in-flight streams complete; new callers open a fresh session.
        try {
          if (!client.closed && !client.destroyed) {
            client.close();
            const drainGuard = setTimeout(() => {
              try { if (!client.destroyed) client.destroy(); } catch {}
            }, 15000);
            if (drainGuard.unref) drainGuard.unref();
          }
        } catch {}
      });

      client.once("close", () => {
        const pendingReject = entry.connectingPromise ? entry.rejectConnecting : null;
        entry.connectingPromise = null;
        entry.rejectConnecting = null;
        cleanup();
        if (pendingReject) pendingReject(new Error(`HTTP/2 session closed before connect (${targetHost})`));
      });
    } catch (e) {
      clearConnectTimer();
      entry.connectingPromise = null;
      entry.rejectConnecting = null;
      this.sessions.delete(targetHost);
      rejectSession(e);
    }

    return connectingPromise;
  }

  evict(targetHost) {
    const entry = this.sessions.get(targetHost);
    if (entry) {
      if (entry.connectTimer) clearTimeout(entry.connectTimer);
      if (entry.pingTimer) clearInterval(entry.pingTimer);
      const pendingReject = entry.connectingPromise ? entry.rejectConnecting : null;
      entry.connectingPromise = null;
      entry.rejectConnecting = null;
      this.sessions.delete(targetHost);
      try { if (entry.client && !entry.client.destroyed) entry.client.destroy(); } catch {}
      if (pendingReject) pendingReject(new Error(`HTTP/2 session evicted (${targetHost})`));
    }
  }

  closeAll() {
    for (const [host] of this.sessions) {
      this.evict(host);
    }
  }
}

const h2Pool = new Http2SessionPool();

module.exports = {
  Http2SessionPool,
  h2Pool,
};
