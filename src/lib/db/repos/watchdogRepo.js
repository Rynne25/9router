import crypto from "node:crypto";
import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";

const MAX_REPORTS = 100;
const RETENTION_DAYS = 7;

function hydrateRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    trigger: row.trigger,
    status: row.status,
    severity: row.severity,
    signature: row.signature,
    engine: row.engine,
    modelUsed: row.modelUsed || null,
    durationMs: Number(row.durationMs || 0),
    title: row.title,
    summary: row.summary,
    issues: parseJson(row.issues, []),
    metrics: parseJson(row.metrics, {}),
    snapshot: parseJson(row.snapshot, {}),
    chatHistory: parseJson(row.chatHistory, []),
  };
}

function hydrateListRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    trigger: row.trigger,
    status: row.status,
    severity: row.severity,
    signature: row.signature,
    engine: row.engine,
    modelUsed: row.modelUsed || null,
    durationMs: Number(row.durationMs || 0),
    title: row.title,
    summary: row.summary,
    issues: parseJson(row.issues, []),
    metrics: parseJson(row.metrics, {}),
    chatHistory: parseJson(row.chatHistory, []),
  };
}

function pruneOldReports(db) {
  const cutoffIso = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.run(`DELETE FROM watchdogReports WHERE createdAt < ? AND status != 'muted'`, [cutoffIso]);
  const countRow = db.get(`SELECT COUNT(*) as c FROM watchdogReports`);
  const total = Number(countRow?.c || 0);
  if (total > MAX_REPORTS) {
    db.run(
      `DELETE FROM watchdogReports WHERE id NOT IN (
         SELECT id FROM watchdogReports ORDER BY createdAt DESC LIMIT ?
       )`,
      [MAX_REPORTS]
    );
  }
}

export async function saveWatchdogReport(report) {
  const db = await getAdapter();
  const now = new Date().toISOString();
  const id = report.id || `wd_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const record = {
    id,
    createdAt: report.createdAt || now,
    updatedAt: now,
    trigger: report.trigger || "manual",
    status: report.status || (report.severity === "ok" ? "resolved" : "open"),
    severity: report.severity || "ok",
    signature: report.signature || "ok",
    engine: report.engine || "rule-based",
    modelUsed: report.modelUsed || null,
    durationMs: Math.max(0, Math.round(Number(report.durationMs || 0))),
    title: String(report.title || "Báo cáo giám sát hệ thống").slice(0, 240),
    summary: String(report.summary || "").slice(0, 8000),
    issues: Array.isArray(report.issues) ? report.issues : [],
    metrics: report.metrics && typeof report.metrics === "object" ? report.metrics : {},
    snapshot: report.snapshot && typeof report.snapshot === "object" ? report.snapshot : {},
    chatHistory: Array.isArray(report.chatHistory) ? report.chatHistory : [],
  };

  db.transaction(function () {
    // Auto-supersede older open reports so the Topbar badge only counts active current issues
    db.run(
      `UPDATE watchdogReports SET status = 'resolved', updatedAt = ? WHERE status = 'open' AND id != ?`,
      [now, record.id]
    );
    db.run(
      `INSERT INTO watchdogReports
        (id, createdAt, updatedAt, trigger, status, severity, signature, engine, modelUsed, durationMs, title, summary, issues, metrics, snapshot, chatHistory)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         updatedAt = excluded.updatedAt,
         status = excluded.status,
         severity = excluded.severity,
         title = excluded.title,
         summary = excluded.summary,
         issues = excluded.issues,
         metrics = excluded.metrics,
         snapshot = excluded.snapshot,
         chatHistory = excluded.chatHistory`,
      [
        record.id,
        record.createdAt,
        record.updatedAt,
        record.trigger,
        record.status,
        record.severity,
        record.signature,
        record.engine,
        record.modelUsed,
        record.durationMs,
        record.title,
        record.summary,
        stringifyJson(record.issues),
        stringifyJson(record.metrics),
        stringifyJson(record.snapshot),
        stringifyJson(record.chatHistory),
      ]
    );
    pruneOldReports(db);
  });

  return record;
}

export async function getWatchdogReports({ limit = 30, status = null } = {}) {
  const db = await getAdapter();
  const safeLimit = Math.min(Math.max(1, Number(limit) || 30), MAX_REPORTS);
  const where = status && status !== "all" ? `WHERE status = ?` : "";
  const params = status && status !== "all" ? [status, safeLimit] : [safeLimit];
  const rows = db.all(
    `SELECT id, createdAt, updatedAt, trigger, status, severity, signature, engine, modelUsed, durationMs, title, summary, issues, metrics, chatHistory
       FROM watchdogReports ${where}
      ORDER BY createdAt DESC LIMIT ?`,
    params
  );
  return rows.map(hydrateListRow);
}

export async function getWatchdogReportById(id) {
  if (!id) return null;
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM watchdogReports WHERE id = ?`, [id]);
  return hydrateRow(row);
}

export async function updateWatchdogReportStatus(id, status) {
  const valid = new Set(["open", "resolved", "muted"]);
  if (!id || !valid.has(status)) return null;
  const db = await getAdapter();
  const now = new Date().toISOString();
  db.run(`UPDATE watchdogReports SET status = ?, updatedAt = ? WHERE id = ?`, [status, now, id]);
  return getWatchdogReportById(id);
}

export async function appendWatchdogChatMessage(id, userMessage, assistantMessage) {
  const db = await getAdapter();
  const existing = await getWatchdogReportById(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const history = [...(existing.chatHistory || [])];
  history.push({ role: "user", content: String(userMessage || ""), timestamp: now });
  history.push({ role: "assistant", content: String(assistantMessage || ""), timestamp: now });
  const trimmed = history.slice(-24);
  db.run(`UPDATE watchdogReports SET chatHistory = ?, updatedAt = ? WHERE id = ?`, [
    stringifyJson(trimmed),
    now,
    id,
  ]);
  return { ...existing, chatHistory: trimmed, updatedAt: now };
}

export async function deleteWatchdogReport(id) {
  if (!id) return false;
  const db = await getAdapter();
  db.run(`DELETE FROM watchdogReports WHERE id = ?`, [id]);
  return true;
}

export async function clearWatchdogReports() {
  const db = await getAdapter();
  db.run(`DELETE FROM watchdogReports WHERE status != 'muted'`);
  return true;
}

export async function getLatestReportBySignature(signature) {
  if (!signature) return null;
  const db = await getAdapter();
  const row = db.get(
    `SELECT id, createdAt, updatedAt, trigger, status, severity, signature, engine, modelUsed, durationMs, title, summary, issues, metrics, chatHistory
       FROM watchdogReports
      WHERE signature = ?
      ORDER BY createdAt DESC LIMIT 1`,
    [signature]
  );
  return hydrateListRow(row);
}

export async function getMutedSignatures() {
  const db = await getAdapter();
  const rows = db.all(`SELECT DISTINCT signature FROM watchdogReports WHERE status = 'muted'`);
  return new Set(rows.map((r) => r.signature).filter(Boolean));
}

export async function getOpenWatchdogSummary() {
  const db = await getAdapter();
  const openRows = db.all(
    `SELECT id, createdAt, severity, title, summary, signature, engine, modelUsed
       FROM watchdogReports
      WHERE status = 'open' AND severity != 'ok'
      ORDER BY createdAt DESC LIMIT 20`
  );
  const latestRow = db.get(
    `SELECT id, createdAt, severity, status, title, engine, modelUsed
       FROM watchdogReports
      ORDER BY createdAt DESC LIMIT 1`
  );

  let criticalCount = 0;
  let warningCount = 0;
  for (const row of openRows) {
    if (row.severity === "critical") criticalCount += 1;
    else if (row.severity === "warning") warningCount += 1;
  }

  const highestSeverity =
    criticalCount > 0 ? "critical" : warningCount > 0 ? "warning" : "ok";

  return {
    openCount: openRows.length,
    criticalCount,
    warningCount,
    highestSeverity,
    latestOpen: openRows[0] || null,
    latestReport: latestRow || null,
  };
}
