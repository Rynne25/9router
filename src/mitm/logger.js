const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { DATA_DIR } = require("./paths");
const { LOG_BLACKLIST_URL_PARTS } = require("./config");

function time() {
  return new Date().toLocaleTimeString("en-US", { hour12: false });
}

const log = (msg) => console.log(`[${time()}] [MITM] ${msg}`);
const err = (msg) => console.error(`[${time()}] ❌ [MITM] ${msg}`);

const DUMP_DIR = path.join(DATA_DIR, "logs", "mitm");
if (!fs.existsSync(DUMP_DIR)) fs.mkdirSync(DUMP_DIR, { recursive: true });

// Clear all files inside DUMP_DIR (called on MITM server start to avoid unbounded growth)
function clearDumpDir() {
  try {
    if (!fs.existsSync(DUMP_DIR)) return;
    for (const f of fs.readdirSync(DUMP_DIR)) {
      try { fs.rmSync(path.join(DUMP_DIR, f), { recursive: true, force: true }); } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

const EMPTY_BODY_RE = /^\s*(\{\s*\}|\[\s*\]|null)?\s*$/;
const MAX_DUMP_FILES = 200;
const MAX_RESPONSE_DUMP_BYTES = 2 * 1024 * 1024;
const MAX_DECODE_OUTPUT_BYTES = 8 * 1024 * 1024;
const SENSITIVE_HEADER_KEYS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-goog-api-key",
  "x-9r-cli-token",
  "x-9r-peer-token",
]);

function redactHeaders(headers) {
  if (!headers || typeof headers !== "object") return {};
  const clean = {};
  for (const [k, v] of Object.entries(headers)) {
    clean[k] = SENSITIVE_HEADER_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : v;
  }
  return clean;
}

let dumpWriteCount = 0;
let dumpPruneInFlight = false;
function pruneDumpDirAsync() {
  if (dumpPruneInFlight) return;
  dumpPruneInFlight = true;
  fs.promises.readdir(DUMP_DIR)
    .then(async (files) => {
      if (files.length <= MAX_DUMP_FILES) return;
      files.sort();
      const removeList = files.slice(0, files.length - MAX_DUMP_FILES);
      await Promise.all(
        removeList.map((f) => fs.promises.rm(path.join(DUMP_DIR, f), { recursive: true, force: true }).catch(() => {}))
      );
    })
    .catch(() => {})
    .finally(() => { dumpPruneInFlight = false; });
}

function writeDumpFileAsync(file, content) {
  dumpWriteCount++;
  fs.promises.writeFile(file, content)
    .then(() => {
      if (dumpWriteCount % 25 === 0) pruneDumpDirAsync();
    })
    .catch(() => {});
}

function slugify(s, max = 80) {
  return String(s).replace(/[^a-zA-Z0-9]/g, "_").substring(0, max);
}

function isBlacklisted(url) {
  if (!url) return false;
  return LOG_BLACKLIST_URL_PARTS.some(part => url.includes(part));
}

// Decode body buffer based on content-encoding header
function decodeBody(buf, encoding) {
  if (!buf || buf.length === 0) return buf;
  try {
    const enc = (encoding || "").toLowerCase();
    if (enc.includes("gzip")) return zlib.gunzipSync(buf, { maxOutputLength: MAX_DECODE_OUTPUT_BYTES });
    if (enc.includes("br")) return zlib.brotliDecompressSync(buf, { maxOutputLength: MAX_DECODE_OUTPUT_BYTES });
    if (enc.includes("deflate")) return zlib.inflateSync(buf, { maxOutputLength: MAX_DECODE_OUTPUT_BYTES });
  } catch { /* return raw on failure */ }
  return buf;
}

// Save raw request: method + url + headers + body
function dumpRequest(req, bodyBuffer, tag = "raw") {
  if (isBlacklisted(req.url)) return null;
  try {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const slug = slugify((req.headers.host || "") + req.url);
    const file = path.join(DUMP_DIR, `${ts}_${tag}_${slug}.req.json`);
    const safeBuf = bodyBuffer.length > MAX_RESPONSE_DUMP_BYTES
      ? bodyBuffer.subarray(0, MAX_RESPONSE_DUMP_BYTES)
      : bodyBuffer;
    let parsed = null;
    try { parsed = JSON.parse(safeBuf.toString()); } catch { /* not JSON */ }
    writeDumpFileAsync(file, JSON.stringify({
      method: req.method,
      url: req.url,
      host: req.headers.host,
      headers: redactHeaders(req.headers),
      body: parsed ?? safeBuf.toString("utf8"),
      ...(bodyBuffer.length > MAX_RESPONSE_DUMP_BYTES ? { truncated: true, originalBytes: bodyBuffer.length } : {}),
    }, null, 2));
    return file;
  } catch { return null; }
}

// Buffer-based response dumper — collects capped chunks then decodes + writes async on end()
function createResponseDumper(req, tag = "raw") {
  if (isBlacklisted(req.url)) return null;
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const slug = slugify((req.headers.host || "") + req.url);
  const file = path.join(DUMP_DIR, `${ts}_${tag}_${slug}.res.txt`);
  let status = 0;
  let headers = {};
  const chunks = [];
  let totalBytes = 0;
  let truncated = false;
  return {
    writeHeader: (s, h) => { status = s; headers = h || {}; },
    writeChunk: (chunk) => {
      if (chunk == null || truncated) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = MAX_RESPONSE_DUMP_BYTES - totalBytes;
      if (remaining <= 0) {
        truncated = true;
        return;
      }
      if (buf.length > remaining) {
        chunks.push(buf.subarray(0, remaining));
        totalBytes += remaining;
        truncated = true;
        return;
      }
      chunks.push(buf);
      totalBytes += buf.length;
    },
    end: () => {
      try {
        const raw = Buffer.concat(chunks);
        const enc = headers["content-encoding"] || headers["Content-Encoding"];
        const decoded = truncated ? raw : decodeBody(raw, enc);
        const text = decoded.toString("utf8") + (truncated ? "\n... [TRUNCATED AT 2MB]" : "");
        // Skip empty / trivially-empty bodies
        if (EMPTY_BODY_RE.test(text)) return;
        // Strip content-encoding since body is now decoded and redact sensitive headers
        const cleanHeaders = redactHeaders(headers);
        delete cleanHeaders["content-encoding"];
        delete cleanHeaders["Content-Encoding"];
        const out = `STATUS: ${status}\nHEADERS: ${JSON.stringify(cleanHeaders, null, 2)}\n---BODY---\n${text}`;
        writeDumpFileAsync(file, out);
      } catch { /* ignore */ }
    },
    file
  };
}

module.exports = { log, err, dumpRequest, createResponseDumper, clearDumpDir };
