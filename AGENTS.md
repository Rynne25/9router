<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 9Router Agent Quick-Start & Mandatory Rules

> **MANDATORY DEPLOY RULE FOR ALL AGENTS:** Operator iterates continuously — **ALWAYS** deploy updates to `:20128` using **Fast Deploy** (`npm run deploy:fast`, `npm run deploy:hot`, or `npm run deploy:sync`), which preserves `.next-cli-build` (`NINEROUTER_INCREMENTAL=1`) and finishes in ~2–20s. **NEVER** use the slow manual pipeline (`npm run cli:pack`, `npm pack`, `npm install -g ...tgz`, or `scripts/install-local-tgz.ps1`), and **NEVER** delete `.next-cli-build/` or `cli/app/` during normal iteration. Only pack `.tgz` / run `install-local-tgz.ps1` if `%APPDATA%\npm\node_modules\9router` does not exist yet or creating an offline release archive for another machine.

- **Primary Handbook (read first for repo map, Fast Deploy & pitfalls):** `9ROUTER_HANDBOOK.md`
- **LLM Proxy Engine (`open-sse/`) guide:** `open-sse/AGENTS.md`
- **Architecture & refactor notes:** `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/refactor-blueprint.md`
- **Tests:** Run `npx vitest run --config tests/vitest.config.js --maxWorkers=2 tests/unit/<file>.test.js` (uses `tests/vitest.config.js` with `@/` and `open-sse/` aliases; avoid bare `npx vitest run` without `--config`).
- **Lint:** Global `npm run lint` contains pre-existing upstream findings — run `npx eslint <changed-files>` on modified files.
- **Anti-Regression Rules:** Read Section 5 of `9ROUTER_HANDBOOK.md` before modifying MITM (`src/mitm/`), Watchdog (`src/lib/watchdog/`), Packaging (`cli/scripts/build-cli.js`, `next.config.mjs`), or Updater (`scripts/install-9router.ps1`, `src/lib/updater/`).
- **GitHub Releases (`pack:cli`):** Build `9router-<ver>.tgz`, `9router.tgz`, and `9router-patch.tgz` (delta update without `node_modules`), upload all 3 to GitHub Releases (`--latest`), **immediately delete local `.tgz` files** (`Remove-Item d:\9router\*.tgz -Force`), and prune older GitHub Releases so at most **2 releases** (`Latest` + 1 rollback) remain.
- **Repo Hygiene (MANDATORY):** Keep `d:\9router` lean and clean at all times:
  - Never commit or leave `*.tgz`, `dist/`, `.next/` (default dev cache — Fast Deploy uses `.next-cli-build/`), `tests/node_modules/`, or bloated `node_modules/.vitest-cache/` on disk.
  - Always remove merged git worktrees (`git worktree remove --force ... && git branch -D ...`) immediately after merging.
- **Fast Deploy loop (`:20128`):**
  1. Edit code -> verify with targeted unit tests & `npx eslint <changed-files>`.
  2. Deploy immediately:
     - `npm run deploy:fast` — default (`Auto` -> incremental `Smart` build ~15–25s, or `HotSync` ~2–4s; auto-skips Next.js build when `cli/app` is fresh).
     - `npm run deploy:hot` — forced `HotSync` (~2–4s) for `src/mitm/`, `cli/`, `custom-server.js`, `public/`, `src/lib/updater/`, `backgroundTokenRefresh.js` (safety-guarded against unbuilt UI/API edits).
     - `npm run deploy:sync` — `Smart -SkipBuild` (~3–5s) when `cli/app` is already built and only needs `robocopy /MT:16` sync to `:20128`.
- **Generated / Protected:** Never hand-edit `open-sse/providers/registry/index.js` (use registry scripts). Keep the `<!-- BEGIN:nextjs-agent-rules -->` block above intact.

