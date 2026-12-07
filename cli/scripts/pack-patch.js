#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const cliDir = path.resolve(__dirname, "..");
const rootDir = path.resolve(cliDir, "..");
const cliAppDir = process.env.NINEROUTER_CLI_APP_DIR || path.join(cliDir, "app");
const stageRoot = path.join(cliDir, ".patch-stage");
const stagePkgDir = path.join(stageRoot, "package");
const outPatchTgz = path.join(rootDir, "9router-patch.tgz");

function copyPatchTree(src, dest, relFromApp = "") {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      const nextRel = relFromApp ? `${relFromApp}/${entry}` : entry;
      if (nextRel === "node_modules" || nextRel === ".next-cli-build/node_modules") {
        continue;
      }
      copyPatchTree(path.join(src, entry), path.join(dest, entry), nextRel);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function buildPatchTarball() {
  if (!fs.existsSync(cliAppDir)) {
    throw new Error(`Missing cli/app directory at ${cliAppDir}`);
  }
  fs.rmSync(stageRoot, { recursive: true, force: true });
  fs.mkdirSync(stagePkgDir, { recursive: true });

  try {
    const topFiles = ["cli.js", "package.json", "LICENSE", "README.md"];
    for (const file of topFiles) {
      const srcFile = path.join(cliDir, file);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, path.join(stagePkgDir, file));
      }
    }

    for (const dir of ["src", "hooks"]) {
      const srcDir = path.join(cliDir, dir);
      if (fs.existsSync(srcDir)) {
        fs.cpSync(srcDir, path.join(stagePkgDir, dir), { recursive: true });
      }
    }

    copyPatchTree(cliAppDir, path.join(stagePkgDir, "app"));

    if (fs.existsSync(outPatchTgz)) {
      fs.rmSync(outPatchTgz, { force: true });
    }
    execFileSync("tar", ["-czf", outPatchTgz, "-C", stageRoot, "package"], {
      stdio: "inherit",
      windowsHide: true,
    });
    const sizeMb = (fs.statSync(outPatchTgz).size / (1024 * 1024)).toFixed(2);
    console.log(`✅ Built delta patch tarball: ${outPatchTgz} (${sizeMb} MB)`);
  } finally {
    fs.rmSync(stageRoot, { recursive: true, force: true });
  }
}

if (require.main === module) {
  buildPatchTarball();
}

module.exports = { buildPatchTarball };
