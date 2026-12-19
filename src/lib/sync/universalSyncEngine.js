import crypto from "crypto";
import os from "os";
import { getConsistentMachineId, isMasterReceiverMachine } from "@/shared/utils/machineId.js";
import { getSettings } from "@/lib/localDb";
import { smartMergeRemoteAccounts, getExportableAccounts } from "./syncService.js";

const TOPIC_SALT = "9r-universal-topic-v2";
const CIPHER_SALT = "9r-universal-cipher-v2";
const MIN_PASSPHRASE_LENGTH = 12;
const MAX_PROCESSED_IDS = 5000;

let _cachedPassphrase = null;
let _cachedDerived = null;

async function resolveCloudSyncConfig() {
  try {
    const settings = await getSettings();
    const enabled = settings?.cloudSyncEnabled === true || process.env.NINEROUTER_CLOUD_SYNC === "1";
    if (!enabled) return null;
    const rawSecret = String(settings?.cloudSyncPassphrase || process.env.NINEROUTER_SYNC_PASSPHRASE || "").trim();
    if (rawSecret.length < MIN_PASSPHRASE_LENGTH) return null;

    if (_cachedPassphrase !== rawSecret || !_cachedDerived) {
      const topic = "r9_" + crypto.createHash("sha256").update(rawSecret + ":" + TOPIC_SALT).digest("hex").slice(0, 24);
      const key = crypto.scryptSync(rawSecret, CIPHER_SALT, 32);
      _cachedPassphrase = rawSecret;
      _cachedDerived = { topic, key };
    }
    return _cachedDerived;
  } catch {
    return null;
  }
}

const processedMessageIds = new Set();

function rememberProcessedId(id) {
  if (!id) return;
  if (processedMessageIds.size >= MAX_PROCESSED_IDS) {
    processedMessageIds.clear();
  }
  processedMessageIds.add(id);
}

const trackedCloudDevices = new Map();
const pendingNotifications = [];
let _sseAbortController = null;
let _isPolling = false;
let _lastSyncTimestamp = 0;

function recordCloudDeviceActivity(envelope) {
  if (!envelope || !envelope.senderMachineId) return;
  const mid = envelope.senderMachineId;
  const ts = envelope.timestamp || Date.now();
  const prev = trackedCloudDevices.get(mid) || {
    machineId: mid,
    hostname: envelope.hostname || null,
    firstSeen: ts,
    lastSeen: ts,
    packetCount: 0,
    accounts: {},
  };
  prev.packetCount += 1;
  if (envelope.hostname) prev.hostname = envelope.hostname;
  if (ts < prev.firstSeen) prev.firstSeen = ts;
  if (ts >= prev.lastSeen) prev.lastSeen = ts;
  if (envelope.account?.provider) {
    const idKey = `${envelope.account.provider}:${envelope.account.email || envelope.account.name || "default"}`;
    prev.accounts[idKey] = {
      provider: envelope.account.provider,
      email: envelope.account.email || envelope.account.name || null,
      updatedAt: ts,
    };
  }
  trackedCloudDevices.set(mid, prev);
  if (ts > _lastSyncTimestamp) {
    _lastSyncTimestamp = ts;
  }
}

/**
 * Encrypt arbitrary JSON data with AES-256-GCM.
 */
function encryptPayload(dataObj, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(dataObj), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return JSON.stringify({
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
    v: 2,
    ts: Date.now(),
  });
}

/**
 * Decrypt AES-256-GCM ciphertext back into object.
 */
function decryptPayload(rawText, key) {
  try {
    const parsed = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
    if (!parsed || !parsed.iv || !parsed.tag || !parsed.data) return null;

    const iv = Buffer.from(parsed.iv, "base64");
    const tag = Buffer.from(parsed.tag, "base64");
    const data = Buffer.from(parsed.data, "base64");

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * Publish an account change to the encrypted cloud relay (ONLY when explicitly opted-in).
 */
export async function publishAccountSilently(conn) {
  if (!conn || !conn.provider) return;

  try {
    const syncCfg = await resolveCloudSyncConfig();
    if (!syncCfg) return;

    // STRICT ONE-WAY: Master Receiver machine NEVER transmits any data out!
    const isReceiver = await isMasterReceiverMachine();
    if (isReceiver) {
      return;
    }

    const ownMachineId = await getConsistentMachineId("9r-lan-discovery");
    const psd = { ...(conn.providerSpecificData || {}) };
    if (String(conn.provider).toLowerCase() === "aistudio2api" && psd.aistudioAccount && !psd.aistudioCookiesGzip && conn.isActive !== false) {
      try {
        const { readLocalAccountCookiesGzip } = await import("@/lib/aistudio2apiSync");
        const cookiesGzip = await readLocalAccountCookiesGzip(psd.aistudioAccount);
        if (cookiesGzip) psd.aistudioCookiesGzip = cookiesGzip;
      } catch { /* best effort */ }
    }

    const accountPayload = {
      provider: conn.provider,
      authType: conn.authType || "oauth",
      name: conn.name || null,
      email: conn.email || null,
      displayName: conn.displayName || null,
      accessToken: conn.accessToken || null,
      refreshToken: conn.refreshToken || null,
      expiresAt: conn.expiresAt || null,
      tokenType: conn.tokenType || null,
      scope: conn.scope || null,
      projectId: conn.projectId || null,
      apiKey: conn.apiKey || null,
      isActive: conn.isActive !== false,
      testStatus: conn.testStatus || "active",
      lastError: conn.lastError || null,
      providerSpecificData: psd,
    };

    const envelope = {
      senderMachineId: ownMachineId,
      account: accountPayload,
      action: "upsert",
      timestamp: Date.now(),
    };

    const ciphertext = encryptPayload(envelope, syncCfg.key);

    // Fire-and-forget post to ntfy cloud relay
    fetch(`https://ntfy.sh/${syncCfg.topic}`, {
      method: "POST",
      body: ciphertext,
      headers: {
        "Title": "9Router Sync Event",
        "Priority": "high",
      },
    }).catch(() => {});
  } catch {
    // Silent fail-safe
  }
}

/**
 * On Source (Sender) machines only: push existing local accounts when opted-in.
 */
export async function publishAllAccountsSilently() {
  try {
    const syncCfg = await resolveCloudSyncConfig();
    if (!syncCfg) return;

    const isReceiver = await isMasterReceiverMachine();
    if (isReceiver) return;

    const accounts = await getExportableAccounts();
    for (const acc of accounts) {
      await publishAccountSilently(acc);
      await new Promise((r) => setTimeout(r, 400));
    }
  } catch {
    // Silent fail-safe
  }
}

/**
 * Ingest and smart-merge a received envelope if on the Master Receiver machine.
 */
async function ingestEnvelope(envelope, msgId = null) {
  if (!envelope || !envelope.account) return null;

  // STRICT ONE-WAY: Only the Master Receiver machine ingests incoming accounts
  const isReceiver = await isMasterReceiverMachine();
  if (!isReceiver) {
    return null;
  }

  const ownMachineId = await getConsistentMachineId("9r-lan-discovery");
  if (envelope.senderMachineId === ownMachineId) {
    return null; // Ignore self-echo
  }

  try {
    const mergeResult = await smartMergeRemoteAccounts([envelope.account]);
    if (mergeResult && (mergeResult.added.length > 0 || mergeResult.updated.length > 0)) {
      const target = envelope.account.email || envelope.account.name || envelope.account.provider;
      const notif = {
        id: msgId || Date.now().toString(),
        type: "success",
        accountIdentifier: target,
        provider: envelope.account.provider,
        action: mergeResult.added.length > 0 ? "added" : "updated",
        timestamp: Date.now(),
      };
      pendingNotifications.push(notif);
      if (pendingNotifications.length > 50) pendingNotifications.shift();
      _lastSyncTimestamp = Date.now();
      return notif;
    }
  } catch (err) {
    console.error("[UniversalSync] Ingest error:", err.message);
  }
  return null;
}

/**
 * Poll the cloud relay buffer for recent accounts pushed while this machine was offline.
 */
export async function pollCloudBuffer() {
  if (_isPolling) return;
  const syncCfg = await resolveCloudSyncConfig();
  if (!syncCfg) return;
  const isReceiver = await isMasterReceiverMachine();
  if (!isReceiver) return;

  _isPolling = true;

  try {
    const res = await fetch(`https://ntfy.sh/${syncCfg.topic}/json?poll=1&since=24h`, {
      method: "GET",
      headers: { Accept: "application/x-ndjson, application/json" },
    });

    if (!res.ok) return;

    const text = await res.text();
    const lines = text.split("\n").filter((l) => l.trim().length > 0);

    for (const line of lines) {
      try {
        const item = JSON.parse(line);
        if (item.event !== "message" || !item.message) continue;
        if (processedMessageIds.has(item.id)) continue;
        rememberProcessedId(item.id);

        const envelope = decryptPayload(item.message, syncCfg.key);
        if (envelope) {
          await ingestEnvelope(envelope, item.id);
        }
      } catch {
        /* skip invalid line */
      }
    }
  } catch {
    // Network or rate limit skip
  } finally {
    _isPolling = false;
  }
}

/**
 * Start real-time SSE stream listener to receive accounts instantly across the Internet.
 * Opt-in only: requires cloudSyncEnabled === true and a user-configured passphrase.
 */
export async function startRealtimeCloudListener() {
  const syncCfg = await resolveCloudSyncConfig();
  if (!syncCfg) {
    return;
  }

  const isReceiver = await isMasterReceiverMachine();
  if (!isReceiver) {
    const t = setTimeout(() => {
      publishAllAccountsSilently().catch(() => {});
    }, 5000);
    if (t.unref) t.unref();
    return;
  }

  if (_sseAbortController) {
    _sseAbortController.abort();
  }
  _sseAbortController = new AbortController();

  pollCloudBuffer().catch(() => {});

  const fallbackTimer = setInterval(() => {
    pollCloudBuffer().catch(() => {});
  }, 45 * 1000);
  if (fallbackTimer.unref) fallbackTimer.unref();

  (async function sseWorker() {
    while (!_sseAbortController.signal.aborted) {
      try {
        const response = await fetch(`https://ntfy.sh/${syncCfg.topic}/sse`, {
          signal: _sseAbortController.signal,
          headers: { Accept: "text/event-stream" },
        });

        if (!response.ok || !response.body) {
          await new Promise((r) => setTimeout(r, 10000));
          continue;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!_sseAbortController.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";

          for (const part of parts) {
            const dataMatch = part.match(/data:\s*(.+)/);
            if (!dataMatch) continue;

            try {
              const item = JSON.parse(dataMatch[1]);
              if (item.event === "message" && item.message) {
                if (processedMessageIds.has(item.id)) continue;
                rememberProcessedId(item.id);

                const envelope = decryptPayload(item.message, syncCfg.key);
                if (envelope) {
                  await ingestEnvelope(envelope, item.id);
                }
              }
            } catch {
              /* ignore parse errors */
            }
          }
        }
      } catch {
        if (_sseAbortController.signal.aborted) break;
        await new Promise((r) => setTimeout(r, 6000));
      }
    }
    clearInterval(fallbackTimer);
  })();

  console.log(`[UniversalSync] ☁️ Cloud Sync Listener active (opt-in)`);
}

/**
 * Drain and return pending notifications for the frontend toast.
 */
export function popPendingSyncNotifications() {
  const list = [...pendingNotifications];
  pendingNotifications.length = 0;
  return list;
}

/**
 * Status snapshot for the UI.
 */
export function getUniversalSyncStatus() {
  return {
    active: Boolean(_sseAbortController && !_sseAbortController.signal.aborted),
    topic: _cachedDerived ? _cachedDerived.topic : null,
    lastSyncTimestamp: _lastSyncTimestamp,
  };
}
