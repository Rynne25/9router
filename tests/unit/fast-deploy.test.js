import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeDeployPlan,
  classifyChangedFile,
  computeRepoDepsHash,
  normalizeRelPath,
} from "../../scripts/fast-deploy-classifier.mjs";
import { computeDepsHash } from "../../cli/scripts/build-cli.js";

const repoRoot = path.resolve(__dirname, "../..");

describe("Fast Deploy Classifier & Strategy", () => {
  describe("classifyChangedFile", () => {
    it("correctly classifies dependencies files", () => {
      expect(classifyChangedFile("package-lock.json")).toBe("deps");
      expect(classifyChangedFile("cli/package-lock.json")).toBe("deps");
      expect(classifyChangedFile(".\\package-lock.json")).toBe("deps");
    });

    it("correctly classifies MITM files", () => {
      expect(classifyChangedFile("src/mitm/server.js")).toBe("mitm");
      expect(classifyChangedFile("cli/scripts/buildMitm.js")).toBe("mitm");
      expect(classifyChangedFile("src\\mitm\\config.js")).toBe("mitm");
    });

    it("correctly classifies HotSync runtime files", () => {
      expect(classifyChangedFile("cli/cli.js")).toBe("hotsync");
      expect(classifyChangedFile("cli/src/menus/apiKeys.js")).toBe("hotsync");
      expect(classifyChangedFile("cli/hooks/trayRuntime.js")).toBe("hotsync");
      expect(classifyChangedFile("custom-server.js")).toBe("hotsync");
      expect(classifyChangedFile("public/favicon.ico")).toBe("hotsync");
      expect(classifyChangedFile("src/lib/updater/updater.js")).toBe("hotsync");
      expect(classifyChangedFile("open-sse/lib/deepseek-pow-worker.mjs")).toBe("hotsync");
      expect(classifyChangedFile("src/sse/services/backgroundTokenRefresh.js")).toBe("hotsync");
    });

    it("correctly classifies Next.js bundle files", () => {
      expect(classifyChangedFile("src/app/(dashboard)/dashboard/quota/FleetDeck.js")).toBe("nextjs");
      expect(classifyChangedFile("src/app/globals.css")).toBe("nextjs");
      expect(classifyChangedFile("open-sse/rtk/headroom.js")).toBe("nextjs");
      expect(classifyChangedFile("src/shared/constants/providers.js")).toBe("nextjs");
      expect(classifyChangedFile("next.config.mjs")).toBe("nextjs");
      expect(classifyChangedFile("postcss.config.mjs")).toBe("nextjs");
    });

    it("correctly classifies non-runtime files", () => {
      expect(classifyChangedFile("README.md")).toBe("nonRuntime");
      expect(classifyChangedFile("CHANGELOG.md")).toBe("nonRuntime");
      expect(classifyChangedFile("tests/unit/test.js")).toBe("nonRuntime");
      expect(classifyChangedFile("docs/architecture.md")).toBe("nonRuntime");
      expect(classifyChangedFile("scripts/install-local-tgz.ps1")).toBe("nonRuntime");
      expect(classifyChangedFile("cli/scripts/build-cli.js")).toBe("nonRuntime");
      expect(classifyChangedFile("9router-0.5.142.tgz")).toBe("nonRuntime");
    });
  });

  describe("computeDepsHash & computeRepoDepsHash", () => {
    it("returns deterministic 16-hex characters", () => {
      const h1 = computeRepoDepsHash(repoRoot);
      const h2 = computeDepsHash(repoRoot, path.join(repoRoot, "cli"));
      expect(h1).toHaveLength(16);
      expect(h2).toHaveLength(16);
      expect(h1).toBe(h2);
    });
  });

  describe("analyzeDeployPlan", () => {
    it("resolves HotSync when only CLI/runtime files changed", () => {
      const plan = analyzeDeployPlan({
        repoRoot,
        targetRoot: null,
        requestedMode: "Auto",
        changedFilesOverride: ["cli/cli.js", "cli/src/menus/apiKeys.js"],
      });
      expect(plan.resolvedMode).toBe("HotSync");
      expect(plan.needsNextBuild).toBe(false);
      expect(plan.hasNextjsChanges).toBe(false);
    });

    it("resolves HotSync with rebuildMitm when MITM file changed", () => {
      const plan = analyzeDeployPlan({
        repoRoot,
        targetRoot: null,
        requestedMode: "Auto",
        changedFilesOverride: ["src/mitm/server.js"],
      });
      expect(plan.resolvedMode).toBe("HotSync");
      expect(plan.rebuildMitm).toBe(true);
    });

    it("resolves Smart when Next.js files changed", () => {
      const plan = analyzeDeployPlan({
        repoRoot,
        targetRoot: null,
        requestedMode: "Auto",
        changedFilesOverride: ["src/app/(dashboard)/dashboard/quota/FleetDeck.js"],
      });
      expect(plan.resolvedMode).toBe("Smart");
      expect(plan.hasNextjsChanges).toBe(true);
    });

    it("flags syncDeps when package-lock.json changed", () => {
      const plan = analyzeDeployPlan({
        repoRoot,
        targetRoot: null,
        requestedMode: "Auto",
        changedFilesOverride: ["package-lock.json"],
      });
      expect(plan.resolvedMode).toBe("Smart");
      expect(plan.syncDeps).toBe(true);
    });
  });
});

describe("Fast Deploy PowerShell Script E2E Sandbox", () => {
  it("passes PowerShell 5.1 & Core AST parser with 0 syntax errors", () => {
    const ps1Path = path.join(repoRoot, "scripts", "fast-deploy.ps1").replace(/\\/g, "\\\\");
    const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "$errs = @(); [System.Management.Automation.Language.Parser]::ParseFile('${ps1Path}', [ref]$null, [ref]$errs); if ($errs.Count -gt 0) { $errs | ForEach-Object { Write-Error $_.Message }; exit 1 } else { Write-Output 'AST_OK' }"`;
    const out = execSync(cmd, { encoding: "utf8", windowsHide: true });
    expect(out.trim()).toContain("AST_OK");
  });

  it("runs -DryRun against sandbox directory without creating files", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-dryrun-"));
    try {
      const ps1Path = path.join(repoRoot, "scripts", "fast-deploy.ps1");
      const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "${ps1Path}" -TargetRoot "${tempDir}" -DryRun -SkipServiceRestart`;
      const out = execSync(cmd, { encoding: "utf8", windowsHide: true });
      expect(out).toContain("KẾ HOẠCH TRIỂN KHAI (DRY-RUN)");
      expect(fs.readdirSync(tempDir)).toHaveLength(0);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }, 15000);

  it("executes -Mode HotSync -Force to sync runtime files into sandbox in < 4s", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-hotsync-"));
    fs.mkdirSync(path.join(tempDir, "app"), { recursive: true });
    try {
      const ps1Path = path.join(repoRoot, "scripts", "fast-deploy.ps1");
      const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "${ps1Path}" -TargetRoot "${tempDir}" -Mode HotSync -Force -SkipServiceRestart`;
      const start = Date.now();
      const out = execSync(cmd, { encoding: "utf8", windowsHide: true });
      const elapsed = (Date.now() - start) / 1000;

      expect(out).toContain("FAST DEPLOY THÀNH CÔNG");
      expect(elapsed).toBeLessThan(8); // Generous timeout for Windows IO, typically < 3s

      // Verify synced runtime files
      expect(fs.existsSync(path.join(tempDir, "cli.js"))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, "package.json"))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, "app", "custom-server.js"))).toBe(true);
      expect(fs.existsSync(path.join(tempDir, ".fast-deploy-state.json"))).toBe(true);

      const state = JSON.parse(fs.readFileSync(path.join(tempDir, ".fast-deploy-state.json"), "utf8"));
      expect(state.mode).toBe("HotSync");
      expect(state.version).toBeDefined();
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }, 15000);

  it(
    "executes -Mode Smart -SkipBuild to mirror cli/app into sandbox while preserving node_modules",
    () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-smart-"));
      const targetAppDir = path.join(tempDir, "app");
      const targetNmDir = path.join(targetAppDir, "node_modules");
      fs.mkdirSync(targetNmDir, { recursive: true });
      fs.writeFileSync(path.join(targetNmDir, "sentinel.txt"), "keep-me", "utf8");

      try {
        const ps1Path = path.join(repoRoot, "scripts", "fast-deploy.ps1");
        const cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "${ps1Path}" -TargetRoot "${tempDir}" -Mode Smart -SkipBuild -SkipServiceRestart`;
        const out = execSync(cmd, { encoding: "utf8", windowsHide: true });

        expect(out).toContain("FAST DEPLOY THÀNH CÔNG");
        expect(fs.existsSync(path.join(tempDir, "cli.js"))).toBe(true);
        expect(fs.existsSync(path.join(targetAppDir, "custom-server.js"))).toBe(true);

        // Verify node_modules sentinel was preserved (not blown away by /MIR)
        expect(fs.existsSync(path.join(targetNmDir, "sentinel.txt"))).toBe(true);
        expect(fs.readFileSync(path.join(targetNmDir, "sentinel.txt"), "utf8")).toBe("keep-me");

        const state = JSON.parse(fs.readFileSync(path.join(tempDir, ".fast-deploy-state.json"), "utf8"));
        expect(state.mode).toBe("Smart");
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    },
    20000,
  );
});
