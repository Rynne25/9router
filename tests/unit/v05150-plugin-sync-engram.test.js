import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { computePluginCredentialScope } from "@/lib/antigravity/antigravityKeyring.js";
import {
  selectEngramAsset,
  getAntigravityPluginsStatus,
} from "@/lib/antigravity/pluginManager.js";

describe("v0.5.150 — Plugin OAuth Scope Sync & Engram Installer", () => {
  it("computes Antigravity plugin credential scope as u<first-16-hex-of-sha256(sub)>", () => {
    const sampleSub = "108472910472910472910";
    const expected = `u${crypto.createHash("sha256").update(sampleSub, "utf8").digest("hex").slice(0, 16)}`;
    expect(computePluginCredentialScope(sampleSub)).toBe(expected);
    expect(computePluginCredentialScope(`  ${sampleSub}  `)).toBe(expected);
    expect(computePluginCredentialScope("")).toBeNull();
    expect(computePluginCredentialScope(null)).toBeNull();
    expect(computePluginCredentialScope(undefined)).toBeNull();
  });

  it("selects correct Gentleman-Programming/engram release asset per OS and arch", () => {
    const assets = [
      { name: "checksums.txt", browser_download_url: "https://example.com/checksums.txt" },
      { name: "engram_3.7.2_windows_amd64.zip", browser_download_url: "https://example.com/win-x64.zip" },
      { name: "engram_3.7.2_windows_arm64.zip", browser_download_url: "https://example.com/win-arm64.zip" },
      { name: "engram_3.7.2_darwin_arm64.tar.gz", browser_download_url: "https://example.com/mac-arm64.tar.gz" },
      { name: "engram_3.7.2_linux_amd64.tar.gz", browser_download_url: "https://example.com/linux-x64.tar.gz" },
    ];
    expect(selectEngramAsset(assets, "win32", "x64")?.name).toBe("engram_3.7.2_windows_amd64.zip");
    expect(selectEngramAsset(assets, "win32", "arm64")?.name).toBe("engram_3.7.2_windows_arm64.zip");
    expect(selectEngramAsset(assets, "darwin", "arm64")?.name).toBe("engram_3.7.2_darwin_arm64.tar.gz");
    expect(selectEngramAsset(assets, "linux", "x64")?.name).toBe("engram_3.7.2_linux_amd64.tar.gz");
  });

  it("detects engram when binary and mcp_config.json entry both exist", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "9router-engram-test-"));
    try {
      const homeDir = path.join(tmpRoot, "home");
      const dataDir = path.join(tmpRoot, "data");
      const engramDir = path.join(dataDir, "antigravity-plugins", "engram");
      const binName = process.platform === "win32" ? "engram.exe" : "engram";
      fs.mkdirSync(engramDir, { recursive: true });
      fs.writeFileSync(path.join(engramDir, binName), "stub", "utf8");
      fs.writeFileSync(path.join(engramDir, "version.txt"), "3.7.2\n", "utf8");

      const mcpDir = path.join(homeDir, ".gemini", "config");
      fs.mkdirSync(mcpDir, { recursive: true });
      fs.writeFileSync(
        path.join(mcpDir, "mcp_config.json"),
        JSON.stringify({ mcpServers: { engram: { command: path.join(engramDir, binName), args: ["mcp", "--tools=agent"] } } }),
        "utf8"
      );

      const status = await getAntigravityPluginsStatus({
        homeDir,
        dataDir,
        skipBinLookup: true,
      });
      const engram = status.plugins.find((p) => p.id === "engram");
      expect(engram?.installed).toBe(true);
      expect(engram?.binaryInstalled).toBe(true);
      expect(engram?.mcpConfigured).toBe(true);
      expect(engram?.version).toBe("3.7.2");
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
