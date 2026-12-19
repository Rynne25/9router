import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { checkFallbackError } from "../../open-sse/services/accountFallback.js";
import { parseGrepLine, grep } from "../../open-sse/rtk/filters/grep.js";
import { autoDetectFilter } from "../../open-sse/rtk/autodetect.js";

const require = createRequire(import.meta.url);
const forge = require("node-forge");
const { generateLeafCert } = require("../../src/mitm/cert/rootCA.js");
const { runGuardianTick, RESTARTING_GRACE_MS } = require("../../src/mitm/hostsGuardian.js");
const { extractModel } = require("../../src/mitm/config.js");

function makeTestRootCA() {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 86400000);
  const attrs = [{ name: "commonName", value: "Test Root CA" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([{ name: "basicConstraints", cA: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { key: keys.privateKey, cert };
}

describe("Wave 2 regressions: MITM cert, guardian, config, RTK grep & AIStudio2API fallback", () => {
  it("generates strictly positive ASN.1 leaf certificate serial numbers", () => {
    const rootCA = makeTestRootCA();
    for (let i = 0; i < 8; i++) {
      const { cert: certPem } = generateLeafCert("daily-cloudcode-pa.googleapis.com", rootCA);
      const parsed = forge.pki.certificateFromPem(certPem);
      const serialHex = parsed.serialNumber;
      expect(serialHex).toMatch(/^[0-9a-f]+$/i);
      const firstByte = parseInt(serialHex.slice(0, 2), 16);
      expect(firstByte & 0x80).toBe(0);
      expect(firstByte).toBeGreaterThan(0);
    }
  });

  it("honors fresh .mitm.restarting marker in hostsGuardian without stripping hosts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-guardian-"));
    try {
      const hostsFile = path.join(tmpDir, "hosts");
      const lockFile = path.join(tmpDir, ".mitm.lock");
      const pidFile = path.join(tmpDir, ".mitm.pid");
      const guardianPidFile = path.join(tmpDir, ".guardian.pid");
      const restartingFile = path.join(tmpDir, ".mitm.restarting");
      const bridgeEventsFile = path.join(tmpDir, "bridge-events.json");

      fs.writeFileSync(hostsFile, "127.0.0.1 daily-cloudcode-pa.googleapis.com\n", "utf8");
      const now = 1_750_000_000_000;
      fs.writeFileSync(restartingFile, String(now - 2000), "utf8");

      let stripped = false;
      const freshRes = await runGuardianTick({
        hostsFile,
        lockFile,
        pidFile,
        guardianPidFile,
        restartingFile,
        bridgeEventsFile,
        consecutiveDeadCount: 1,
        now,
        probePortFn: async () => false,
        isPidAliveFn: () => false,
        removeHostsFn: async () => { stripped = true; },
      });
      expect(freshRes.action).toBe("restarting");
      expect(freshRes.consecutiveDeadCount).toBe(0);
      expect(stripped).toBe(false);

      // Expired marker (> RESTARTING_GRACE_MS) must no longer block dead detection
      fs.writeFileSync(restartingFile, String(now - RESTARTING_GRACE_MS - 1000), "utf8");
      const expiredRes = await runGuardianTick({
        hostsFile,
        lockFile,
        pidFile,
        guardianPidFile,
        restartingFile,
        bridgeEventsFile,
        consecutiveDeadCount: 1,
        now,
        probePortFn: async () => false,
        isPidAliveFn: () => false,
        removeHostsFn: async () => { stripped = true; },
      });
      expect(expiredRes.action).toBe("cleaned-and-exit");
      expect(stripped).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("maps numeric thinkingLevel 2 -> medium and 3 -> high for tiered models", () => {
    const body2 = Buffer.from(JSON.stringify({
      model: "gemini-4-neon",
      request: { generationConfig: { thinkingConfig: { thinkingLevel: 2 } } },
    }));
    const body3 = Buffer.from(JSON.stringify({
      model: "gemini-4-hydrogen",
      request: { generationConfig: { thinkingConfig: { thinkingLevel: "3" } } },
    }));
    expect(extractModel("/v1internal:streamGenerateContent", body2)).toBe("gemini-4-neon-medium");
    expect(extractModel("/v1internal:streamGenerateContent", body3)).toBe("gemini-4-hydrogen-high");
  });

  it("rejects ISO-8601 timestamps and JSON clock lines in RTK grep detector while preserving real grep", () => {
    expect(parseGrepLine("2026-12-15T07:58:08Z INFO server started")).toBeNull();
    expect(parseGrepLine("2026-12-15 12:34:56 WARN retry")).toBeNull();
    expect(parseGrepLine("12:34:56 INFO ready")).toBeNull();
    expect(parseGrepLine('  "timestamp": "12:34:56"')).toBeNull();
    expect(parseGrepLine("src/app.js:42:const x = 1;")).toEqual({
      file: "src/app.js",
      lineNumStr: "42",
      content: "const x = 1;",
    });
    expect(parseGrepLine("C:\\work\\app.js:12:return true;")).toEqual({
      file: "C:\\work\\app.js",
      lineNumStr: "12",
      content: "return true;",
    });

    const isoLog = Array.from({ length: 12 }, (_, i) => `2026-12-15T07:58:${10 + i}Z INFO line ${i}`).join("\n");
    expect(autoDetectFilter(isoLog)).not.toBe(grep);
    expect(grep(isoLog)).toBe(isoLog);
  });

  it("uses short cooldown for sidecar pool-wide no-eligible-accounts while preserving 1h lock for missing account", () => {
    const poolEmpty = checkFallbackError(
      400,
      '{"error":{"message":"No eligible AI Studio accounts available right now"}}',
      0,
      "aistudio2api"
    );
    expect(poolEmpty.shouldFallback).toBe(true);
    expect(poolEmpty.accountMissing).toBe(false);
    expect(poolEmpty.classifiedAs).toBe("sidecarNoEligibleAccounts");
    expect(poolEmpty.cooldownMs).toBeLessThanOrEqual(30000);

    const missingAccount = checkFallbackError(
      400,
      '{"error":{"message":"No eligible AI Studio accounts: account dead@example.com does not exist"}}',
      0,
      "aistudio2api"
    );
    expect(missingAccount.shouldFallback).toBe(true);
    expect(missingAccount.accountMissing).toBe(true);
    expect(missingAccount.cooldownMs).toBe(3600000);
  });
});
