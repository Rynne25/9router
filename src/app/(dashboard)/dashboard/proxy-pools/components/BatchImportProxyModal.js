"use client";

import { useState } from "react";
import { Button, Modal } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

export function parseProxyLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  if (trimmed.includes("://")) {
    const parsed = new URL(trimmed);
    const hostLabel = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    return {
      proxyUrl: parsed.toString(),
      name: `Proxy ${hostLabel}`,
    };
  }

  const parts = trimmed.split(":");
  if (parts.length === 4) {
    const [host, port, username, password] = parts;
    if (!host || !port || !username || !password) {
      throw new Error("Định dạng host:port:user:pass không hợp lệ");
    }

    const proxyUrl = `http://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}`;
    const parsed = new URL(proxyUrl);
    return {
      proxyUrl: parsed.toString(),
      name: `Proxy ${host}:${port}`,
    };
  }

  throw new Error("Định dạng không được hỗ trợ");
}

export default function BatchImportProxyModal({
  isOpen = false,
  onClose,
  proxyPools = [],
  onSuccess,
}) {
  const [batchImportText, setBatchImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const notify = useNotificationStore();

  const handleClose = () => {
    if (importing) return;
    setBatchImportText("");
    onClose?.();
  };

  const handleBatchImport = async () => {
    const lines = batchImportText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      notify.warning("Vui lòng dán ít nhất 1 dòng proxy.");
      return;
    }

    const parsedEntries = [];
    const invalidLines = [];

    lines.forEach((line, index) => {
      try {
        const parsed = parseProxyLine(line);
        if (parsed) {
          parsedEntries.push({
            ...parsed,
            lineNumber: index + 1,
          });
        }
      } catch (error) {
        invalidLines.push(`Dòng ${index + 1}: ${error.message}`);
      }
    });

    if (invalidLines.length > 0) {
      notify.error(`Định dạng proxy không hợp lệ:\n${invalidLines.join("\n")}`);
      return;
    }

    setImporting(true);
    try {
      const existingKeys = new Set(
        proxyPools.map((pool) => `${(pool.proxyUrl || "").trim()}|||${(pool.noProxy || "").trim()}`)
      );

      let created = 0;
      let skipped = 0;
      let failed = 0;

      for (const entry of parsedEntries) {
        const dedupeKey = `${entry.proxyUrl}|||`;
        if (existingKeys.has(dedupeKey)) {
          skipped += 1;
          continue;
        }

        const res = await fetch("/api/proxy-pools", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: entry.name,
            proxyUrl: entry.proxyUrl,
            noProxy: "",
            isActive: true,
          }),
        });

        if (res.ok) {
          created += 1;
          existingKeys.add(dedupeKey);
        } else {
          failed += 1;
        }
      }

      await onSuccess?.();
      handleClose();
      notify.success(
        `Nhập hàng loạt hoàn tất: Đã tạo ${created}, Bỏ qua trùng lặp ${skipped}, Thất bại ${failed}`
      );
    } catch (error) {
      console.log("Error batch importing proxies:", error);
      notify.error("Nhập hàng loạt thất bại");
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title="Nhập hàng loạt Proxy" onClose={handleClose}>
      <div className="flex flex-col gap-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-text-main">
            Dán danh sách Proxy (Một dòng mỗi proxy)
          </label>
          <textarea
            value={batchImportText}
            onChange={(e) => setBatchImportText(e.target.value)}
            placeholder={"http://user:pass@127.0.0.1:7897\n127.0.0.1:7897:user:pass"}
            className="glass-well min-h-[180px] w-full rounded-xl p-3 font-mono text-xs text-text-main transition-all focus:border-sky-400/50 focus:outline-none"
          />
          <p className="mt-1.5 text-xs text-text-muted">
            Định dạng hỗ trợ: <code>protocol://user:pass@host:port</code> hoặc <code>host:port:user:pass</code>
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
          <Button
            fullWidth
            onClick={handleBatchImport}
            disabled={!batchImportText.trim() || importing}
          >
            {importing ? "Đang nhập..." : "Nhập danh sách"}
          </Button>
          <Button fullWidth variant="ghost" onClick={handleClose} disabled={importing}>
            Hủy
          </Button>
        </div>
      </div>
    </Modal>
  );
}
