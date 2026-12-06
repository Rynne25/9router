import { describe, it, expect, vi, afterEach } from "vitest";
import portManager from "@/mitm/portManager.js";

describe("MITM portManager.isProcessAlive Windows EPERM & POSIX EACCES handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("treats EPERM (Windows elevated PID probed by non-elevated process) as alive", () => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      const err = new Error("kill EPERM");
      err.code = "EPERM";
      throw err;
    });
    expect(portManager.isProcessAlive(8860)).toBe(true);
  });

  it("treats EACCES (POSIX root PID probed by non-root process) as alive", () => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      const err = new Error("kill EACCES");
      err.code = "EACCES";
      throw err;
    });
    expect(portManager.isProcessAlive(1234)).toBe(true);
  });

  it("returns false for ESRCH (dead PID) and invalid PIDs", () => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      const err = new Error("kill ESRCH");
      err.code = "ESRCH";
      throw err;
    });
    expect(portManager.isProcessAlive(999999)).toBe(false);
    expect(portManager.isProcessAlive(0)).toBe(false);
    expect(portManager.isProcessAlive(null)).toBe(false);
    expect(portManager.isProcessAlive("abc")).toBe(false);
  });
});
