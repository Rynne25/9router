import { execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const NON_RUNTIME_REGEX =
  /^(tests\/|docs\/|scripts\/|cli\/scripts\/|gitbook\/|\.github\/|\.claude\/|\.docs\/|\.PR\/|\.next-analyze\/|\.kiro\/|9router-.*\.tgz$|.*\.(md|log|pem)$|eslint\.config\.mjs$|jsconfig\.json$)/i;

const MITM_REGEX = /^(src\/mitm\/|cli\/scripts\/buildMitm\.js$)/i;

const HOTSYNC_EXACT = new Set([
  "cli/cli.js",
  "cli/package.json",
  "custom-server.js",
  "open-sse/lib/deepseek-pow-worker.mjs",
  "open-sse/lib/deepseek-pow-hash.js",
  "src/sse/services/backgroundTokenRefresh.js",
]);

const HOTSYNC_PREFIXES = ["cli/src/", "cli/hooks/", "public/", "src/lib/updater/"];

const NEXTJS_PREFIXES = [
  "src/app/",
  "src/sse/",
  "src/shared/",
  "src/store/",
  "src/lib/",
  "src/hooks/",
  "open-sse/",
  "i18n/",
];

const NEXTJS_FILES = new Set([
  "next.config.mjs",
  "postcss.config.mjs",
  "src/app/globals.css",
]);

export function normalizeRelPath(p) {
  return String(p || "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .trim();
}

export function classifyChangedFile(rawPath) {
  const p = normalizeRelPath(rawPath);
  if (!p) return "nonRuntime";

  if (p === "package-lock.json" || p === "cli/package-lock.json") {
    return "deps";
  }

  if (MITM_REGEX.test(p)) {
    return "mitm";
  }

  if (HOTSYNC_EXACT.has(p) || HOTSYNC_PREFIXES.some((pref) => p.startsWith(pref))) {
    return "hotsync";
  }

  if (NON_RUNTIME_REGEX.test(p)) {
    return "nonRuntime";
  }

  if (
    NEXTJS_FILES.has(p) ||
    NEXTJS_PREFIXES.some((pref) => p.startsWith(pref)) ||
    p.endsWith(".jsx") ||
    p.endsWith(".tsx")
  ) {
    return "nextjs";
  }

  // Root package.json is checked in analyzeDeployPlan; generic fallback
  if (p === "package.json") return "deps";

  return "nextjs";
}

export function computeRepoDepsHash(repoRoot) {
  const appPkgPath = path.join(repoRoot, "package.json");
  const cliPkgPath = path.join(repoRoot, "cli", "package.json");
  const lockPath = path.join(repoRoot, "package-lock.json");

  const appPkg = fs.existsSync(appPkgPath) ? JSON.parse(fs.readFileSync(appPkgPath, "utf8")) : {};
  const cliPkg = fs.existsSync(cliPkgPath) ? JSON.parse(fs.readFileSync(cliPkgPath, "utf8")) : {};
  const lockContent = fs.existsSync(lockPath) ? fs.readFileSync(lockPath, "utf8") : "";

  const hash = crypto.createHash("sha256");
  hash.update(
    JSON.stringify({
      dependencies: appPkg.dependencies || {},
      optionalDependencies: appPkg.optionalDependencies || {},
      cliDependencies: cliPkg.dependencies || {},
    }),
  );
  if (lockContent) hash.update(lockContent);
  return hash.digest("hex").slice(0, 16);
}

export function isCliAppUpToDate(repoRoot, nextjsChangedFiles = []) {
  const cliAppDir = path.join(repoRoot, "cli", "app");
  const buildIdPath = path.join(cliAppDir, ".next-cli-build", "BUILD_ID");
  const cliPkgPath = path.join(cliAppDir, "package.json");
  const rootPkgPath = path.join(repoRoot, "package.json");
  const mitmServerPath = path.join(cliAppDir, "src", "mitm", "server.js");

  if (
    !fs.existsSync(cliAppDir) ||
    !fs.existsSync(buildIdPath) ||
    !fs.existsSync(cliPkgPath) ||
    !fs.existsSync(rootPkgPath) ||
    !fs.existsSync(mitmServerPath)
  ) {
    return false;
  }

  try {
    const rootVersion = JSON.parse(fs.readFileSync(rootPkgPath, "utf8")).version;
    const cliVersion = JSON.parse(fs.readFileSync(cliPkgPath, "utf8")).version;
    if (rootVersion !== cliVersion) return false;

    if (nextjsChangedFiles.length === 0) return true;

    const buildMtime = fs.statSync(buildIdPath).mtimeMs;
    for (const f of nextjsChangedFiles) {
      const fullPath = path.join(repoRoot, f);
      if (fs.existsSync(fullPath)) {
        if (fs.statSync(fullPath).mtimeMs > buildMtime) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function getGitChangedFiles(repoRoot, baseSha = null) {
  const files = new Set();
  try {
    const statusOut = execSync("git status --porcelain", {
      cwd: repoRoot,
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    for (const line of statusOut.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const filePart = line.slice(3).trim();
      const arrowIdx = filePart.indexOf(" -> ");
      const filePath = arrowIdx !== -1 ? filePart.slice(arrowIdx + 4) : filePart;
      if (filePath) files.add(normalizeRelPath(filePath));
    }

    if (baseSha) {
      try {
        const diffOut = execSync(`git diff --name-only ${baseSha}..HEAD`, {
          cwd: repoRoot,
          encoding: "utf8",
          windowsHide: true,
          timeout: 5000,
        });
        for (const line of diffOut.split(/\r?\n/)) {
          if (line.trim()) files.add(normalizeRelPath(line));
        }
      } catch {
        // baseSha might be from another machine or rebase
      }
    }
  } catch {
    // Not a git repo or git not found
  }
  return [...files];
}

export function analyzeDeployPlan({
  repoRoot,
  targetRoot,
  requestedMode = "Auto",
  skipBuild = false,
  syncDeps = false,
  changedFilesOverride = null,
} = {}) {
  const rootPkgPath = path.join(repoRoot, "package.json");
  const rootPkg = fs.existsSync(rootPkgPath) ? JSON.parse(fs.readFileSync(rootPkgPath, "utf8")) : {};
  const repoVersion = rootPkg.version || "0.0.0";

  let commitSha = "unknown";
  try {
    commitSha = execSync("git rev-parse HEAD", {
      cwd: repoRoot,
      encoding: "utf8",
      windowsHide: true,
      timeout: 3000,
    }).trim();
  } catch {}

  const stateFilePath = targetRoot ? path.join(targetRoot, ".fast-deploy-state.json") : null;
  let deployState = null;
  if (stateFilePath && fs.existsSync(stateFilePath)) {
    try {
      const rawState = fs.readFileSync(stateFilePath, "utf8").replace(/^\uFEFF/, "");
      deployState = JSON.parse(rawState);
    } catch {}
  }

  const installedPkgPath = targetRoot ? path.join(targetRoot, "package.json") : null;
  let installedVersion = "unknown";
  if (installedPkgPath && fs.existsSync(installedPkgPath)) {
    try {
      installedVersion = JSON.parse(fs.readFileSync(installedPkgPath, "utf8")).version || "unknown";
    } catch {}
  }

  const changedRawFiles =
    changedFilesOverride !== null
      ? changedFilesOverride
      : getGitChangedFiles(repoRoot, deployState?.commitSha || null);

  const buckets = {
    deps: [],
    nextjs: [],
    mitm: [],
    hotsync: [],
    nonRuntime: [],
  };

  const currentDepsHash = computeRepoDepsHash(repoRoot);
  const prevDepsHash = deployState?.depsHash || null;
  const depsHashChanged = prevDepsHash !== null && prevDepsHash !== currentDepsHash;

  for (const raw of changedRawFiles) {
    const p = normalizeRelPath(raw);
    if (!p) continue;
    if (p === "package.json") {
      if (depsHashChanged) {
        buckets.deps.push(p);
      } else {
        buckets.hotsync.push(p);
      }
      continue;
    }
    const cat = classifyChangedFile(p);
    buckets[cat].push(p);
  }

  const hasDepsChanges = buckets.deps.length > 0 || depsHashChanged || syncDeps;
  const hasNextjsChanges = buckets.nextjs.length > 0;
  const hasMitmChanges = buckets.mitm.length > 0;
  const hasHotsyncChanges = buckets.hotsync.length > 0;

  const cliAppFresh = isCliAppUpToDate(repoRoot, buckets.nextjs);

  let resolvedMode = requestedMode;
  let reason = "";

  if (requestedMode === "Auto") {
    if (hasDepsChanges) {
      resolvedMode = "Smart";
      reason = "Dependencies hoac package.json thay doi -> Can che do Smart de dong bo goi.";
    } else if (hasNextjsChanges) {
      resolvedMode = "Smart";
      reason = cliAppFresh
        ? "Ma nguon Next.js da co ban build san trong cli/app -> Che do Smart (su dung ban build san)."
        : "Ma nguon Next.js thay doi -> Can che do Smart de bien dich lai giao dien/API.";
    } else if (hasMitmChanges) {
      resolvedMode = "HotSync";
      reason = "Chi thay doi MITM server -> HotSync (bien dich nhanh esbuild ~0.2s).";
    } else if (hasHotsyncChanges) {
      resolvedMode = "HotSync";
      reason = "Chi thay doi CLI / runtime files -> HotSync truc tiep (~2-3s).";
    } else {
      // No code changes detected: check version mismatch
      if (installedVersion !== repoVersion) {
        resolvedMode = "Smart";
        reason = `Phien ban khac nhau (${installedVersion} -> ${repoVersion}) -> Dong bo Smart.`;
      } else {
        resolvedMode = "HotSync";
        reason = "Khong phat hien thay doi lon -> HotSync nhanh.";
      }
    }
  } else if (requestedMode === "HotSync") {
    reason = "Che do HotSync duoc chi dinh thu cong.";
  } else {
    reason = "Che do Smart duoc chi dinh thu cong.";
  }

  const canSkipBuild = Boolean(skipBuild || (cliAppFresh && !hasDepsChanges));
  const needsNextBuild = resolvedMode === "Smart" && !canSkipBuild;
  const rebuildMitm = hasMitmChanges || (!fs.existsSync(path.join(repoRoot, "cli", "app", "src", "mitm", "server.js")));

  return {
    requestedMode,
    resolvedMode,
    reason,
    repoVersion,
    installedVersion,
    commitSha,
    depsHash: currentDepsHash,
    syncDeps: hasDepsChanges,
    cliDepsChanged: buckets.deps.some((p) => p.includes("cli/")),
    rebuildMitm,
    needsNextBuild,
    canSkipBuild,
    hasNextjsChanges,
    buckets,
  };
}

// CLI runner
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let repo = process.cwd();
  let target = "";
  let mode = "Auto";
  let skipBuild = false;
  let syncDeps = false;
  let asJson = false;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--repo" && args[i + 1]) repo = args[++i];
    else if (a === "--target" && args[i + 1]) target = args[++i];
    else if (a === "--mode" && args[i + 1]) mode = args[++i];
    else if (a === "--skip-build") skipBuild = true;
    else if (a === "--sync-deps") syncDeps = true;
    else if (a === "--json") asJson = true;
  }

  const plan = analyzeDeployPlan({
    repoRoot: repo,
    targetRoot: target,
    requestedMode: mode,
    skipBuild,
    syncDeps,
  });

  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
  } else {
    console.log(`Plan: ${plan.resolvedMode} (${plan.reason})`);
    console.log(`Repo: ${plan.repoVersion} | Installed: ${plan.installedVersion}`);
    console.log(`Build Next.js: ${plan.needsNextBuild} | Rebuild MITM: ${plan.rebuildMitm}`);
  }
}
