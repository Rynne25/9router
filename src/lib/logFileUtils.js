import fs from "node:fs";
import path from "node:path";

export const DEFAULT_MAX_LOG_BYTES = 5 * 1024 * 1024;
export const DEFAULT_TAIL_READ_BYTES = 65536;

/**
 * Rotate a log file when its size exceeds maxBytes (file -> file.1).
 * Best-effort and safe when file does not exist or is locked on Windows.
 */
export function rotateLogIfNeeded(filePath, maxBytes = DEFAULT_MAX_LOG_BYTES) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < maxBytes) return false;
    const backup = `${filePath}.1`;
    try { fs.rmSync(backup, { force: true }); } catch {}
    try {
      fs.renameSync(filePath, backup);
      return true;
    } catch {
      // On Windows, active open handles can block renameSync; truncate in place as fallback.
      try {
        fs.copyFileSync(filePath, backup);
        fs.truncateSync(filePath, 0);
        return true;
      } catch {
        return false;
      }
    }
  } catch {
    return false;
  }
}

/**
 * Bounded tail reader — reads at most maxReadBytes from the end of filePath
 * instead of loading multi-megabyte logs into heap.
 */
export function readTailLines(filePath, maxLines = 200, maxReadBytes = DEFAULT_TAIL_READ_BYTES, { filterEmpty = false } = {}) {
  let fd = null;
  try {
    if (!filePath || !fs.existsSync(filePath)) return "";
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) return "";
    const readSize = Math.min(stat.size, Math.max(1024, maxReadBytes));
    const start = Math.max(0, stat.size - readSize);
    const buf = Buffer.allocUnsafe(readSize);
    fd = fs.openSync(filePath, "r");
    const bytesRead = fs.readSync(fd, buf, 0, readSize, start);
    let text = buf.subarray(0, bytesRead).toString("utf8");
    if (start > 0) {
      // Drop potentially truncated leading partial line when seeking mid-file.
      const nl = text.indexOf("\n");
      if (nl !== -1) text = text.slice(nl + 1);
    }
    let lines = text.split(/\r?\n/);
    if (filterEmpty) lines = lines.filter(Boolean);
    return lines.slice(-Math.max(1, maxLines)).join("\n");
  } catch {
    return "";
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

export function ensureParentDir(filePath) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  } catch {}
}
