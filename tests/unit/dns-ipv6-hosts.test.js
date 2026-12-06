import { describe, it, expect } from "vitest";
import dnsConfig from "@/mitm/dns/dnsConfig.js";

describe("MITM dnsConfig dual-stack IPv4 + IPv6 hosts protection", () => {
  it("detects missing ::1 entries on legacy IPv4-only hosts without duplicating 127.0.0.1", () => {
    const legacyHosts = [
      "127.0.0.1 localhost",
      "::1 localhost",
      "127.0.0.1 daily-cloudcode-pa.googleapis.com",
      "127.0.0.1 cloudcode-pa.googleapis.com",
      "",
    ].join("\r\n");

    expect(dnsConfig.hasDualStackHostMapping(legacyHosts, "daily-cloudcode-pa.googleapis.com")).toBe(false);
    expect(dnsConfig.getMissingHostLines(legacyHosts, dnsConfig.TOOL_HOSTS.antigravity)).toEqual([
      "::1 daily-cloudcode-pa.googleapis.com",
      "::1 cloudcode-pa.googleapis.com",
    ]);
  });

  it("reports dual-stack active and zero missing lines when both 127.0.0.1 and ::1 are mapped", () => {
    const dualStackHosts = [
      "127.0.0.1 daily-cloudcode-pa.googleapis.com",
      "::1 daily-cloudcode-pa.googleapis.com",
      "127.0.0.1 cloudcode-pa.googleapis.com",
      "::1 cloudcode-pa.googleapis.com",
    ].join("\n");

    for (const host of dnsConfig.TOOL_HOSTS.antigravity) {
      expect(dnsConfig.hasDualStackHostMapping(dualStackHosts, host)).toBe(true);
    }
    expect(dnsConfig.getMissingHostLines(dualStackHosts, dnsConfig.TOOL_HOSTS.antigravity)).toEqual([]);
  });

  it("ignores commented lines when checking hosts entries", () => {
    const commented = [
      "# 127.0.0.1 daily-cloudcode-pa.googleapis.com",
      "# ::1 daily-cloudcode-pa.googleapis.com",
    ].join("\n");

    expect(dnsConfig.hasHostIpMapping(commented, "127.0.0.1", "daily-cloudcode-pa.googleapis.com")).toBe(false);
    expect(dnsConfig.hasHostIpMapping(commented, "::1", "daily-cloudcode-pa.googleapis.com")).toBe(false);
  });
});
