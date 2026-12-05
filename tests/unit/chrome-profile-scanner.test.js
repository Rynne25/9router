import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import {
  resolveInteractiveUserEnv,
  scanLocalChromiumProfiles,
} from "../../src/lib/chromeProfileScanner.js";

const tmpDirs = [];

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "9r-chrome-scan-"));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length) {
    const d = tmpDirs.pop();
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe("chromeProfileScanner", () => {
  it("scans signed-in Google accounts from Local State and Preferences across multiple browsers", () => {
    const root = makeTempDir();
    const chromeDir = path.join(root, "ChromeUserData");
    const edgeDir = path.join(root, "EdgeUserData");

    fs.mkdirSync(path.join(chromeDir, "Default"), { recursive: true });
    fs.mkdirSync(path.join(chromeDir, "Profile 2"), { recursive: true });
    fs.mkdirSync(path.join(edgeDir, "Default"), { recursive: true });

    fs.writeFileSync(
      path.join(chromeDir, "Local State"),
      JSON.stringify({
        profile: {
          info_cache: {
            Default: { name: "Work", user_name: "alice@gmail.com" },
            "Profile 2": { name: "Personal", user_name: "" },
          },
        },
      })
    );

    fs.writeFileSync(
      path.join(chromeDir, "Profile 2", "Preferences"),
      JSON.stringify({
        account_info: [{ email: "bob@gmail.com" }],
      })
    );

    fs.writeFileSync(
      path.join(edgeDir, "Default", "Preferences"),
      JSON.stringify({
        profile: { name: "EdgeMain" },
        account_info: [{ email: "edgeuser@gmail.com" }],
      })
    );

    const result = scanLocalChromiumProfiles([
      { id: "chrome", name: "Google Chrome", userDataDir: chromeDir },
      { id: "edge", name: "Microsoft Edge", userDataDir: edgeDir },
      { id: "brave", name: "Brave", userDataDir: path.join(root, "MissingBrave") },
    ]);

    expect(result.detectedBrowsers.map((b) => b.id)).toEqual(["chrome", "edge"]);
    expect(result.profiles).toHaveLength(3);
    expect(result.profiles.map((p) => p.email).sort()).toEqual([
      "alice@gmail.com",
      "bob@gmail.com",
      "edgeuser@gmail.com",
    ]);
  });

  it("normalizes interactive user environment without pointing to systemprofile", () => {
    const env = resolveInteractiveUserEnv({
      USERPROFILE: "C:\\Windows\\System32\\config\\systemprofile",
      LOCALAPPDATA: "C:\\Windows\\System32\\config\\systemprofile\\AppData\\Local",
      APPDATA: process.env.APPDATA || "",
      USERNAME: process.env.USERNAME || "",
    });
    expect(env.USERPROFILE).toBeTruthy();
    if (process.platform === "win32" && !String(os.homedir()).toLowerCase().includes("systemprofile")) {
      expect(String(env.USERPROFILE).toLowerCase()).not.toContain("systemprofile");
      expect(String(env.LOCALAPPDATA).toLowerCase()).not.toContain("systemprofile");
    }
  });
});
