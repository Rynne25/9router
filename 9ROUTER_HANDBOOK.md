# 9Router — Cẩm Nang Toàn Tập Cho Operator & AI Agent

Tài liệu hợp nhất giúp **Operator** triển khai cực nhanh lên Windows service `:20128` và giúp **AI Agent** đọc một lần là nắm trọn bản đồ mã nguồn, luồng xử lý request, cách tìm file tức thì, chạy test/lint đúng cách và giữ repository gọn nhẹ.

---

## Phần 1 — Fast Deploy & Cập Nhật Live Service (`:20128`)

Trên Windows, 9Router service đang chạy từ bản cài global tại `%APPDATA%\npm\node_modules\9router` (dữ liệu thật nằm tách biệt ở `%APPDATA%\9router`). Thay vì đóng gói `.tgz` + `npm install -g` mỗi lần sửa code (mất 2–4 phút), repo dùng hệ thống **Fast Deploy** gồm:
- Điều phối: `scripts/fast-deploy.ps1`
- Bộ phân loại thay đổi: `scripts/fast-deploy-classifier.mjs`
- Lõi build giữ cache: `cli/scripts/build-cli.js` (với `NINEROUTER_INCREMENTAL=1`)

> **QUY TẮC BẮT BUỘC CHO AI AGENT (DO OPERATOR THAY ĐỔI LIÊN TỤC):**
> 1. **LUÔN dùng Fast Deploy** (`npm run deploy:fast`, `npm run deploy:hot`, hoặc `npm run deploy:sync`) sau khi sửa code và xác minh test/lint xong.
> 2. **TUYỆT ĐỐI KHÔNG dùng quy trình thủ công chậm** (`npm run cli:pack`, `npm pack`, `npm install -g 9router-*.tgz`, `scripts/install-local-tgz.ps1`, hoặc tự chạy `node cli/scripts/build-cli.js` không có `NINEROUTER_INCREMENTAL=1`) khi Operator đang phát triển/cập nhật liên tục.
> 3. **TUYỆT ĐỐI KHÔNG xóa** `.next-cli-build/` và `cli/app/` trong lúc làm việc vì đó là bộ nhớ đệm giúp Turbopack biên dịch lại siêu nhanh.
> 4. Chỉ ngoại lệ dùng `cli:pack` + `install-local-tgz.ps1` khi: (a) máy chưa từng cài global ở `%APPDATA%\npm\node_modules\9router`, (b) thay đổi cấu trúc `bin` trong `cli/package.json`, hoặc (c) cần xuất file `.tgz` mang sang máy khác.

### 1.0 Vòng lặp Build Nhanh cho Agent khi sửa code liên tục

| Tình huống sửa code | Cách CẤM (Chậm 2–4 phút) | Cách BẮT BUỘC (Nhanh ~2–20 giây) |
| :--- | :--- | :--- |
| Sửa UI/API/Engine (`src/app/`, `open-sse/`, `src/lib/`, `src/store/`) | `npm run cli:pack` + `npm install -g` | Chạy test liên quan → chạy thẳng **`npm run deploy:fast`** (tự kích hoạt `Smart` incremental, giữ `.next-cli-build`, bỏ qua `node_modules`) |
| Chỉ sửa MITM (`src/mitm/`), `cli/*`, `custom-server.js`, `public/*`, `src/lib/updater/*` | Chạy `npm run build` / `cli:pack` | Chạy thẳng **`npm run deploy:hot`** (hoặc `npm run deploy:fast` → tự chọn `HotSync` ~2–4s, esbuild MITM ~0.2s) |
| Đã build xong `cli/app` hoặc chỉ vừa sửa script/UI nhỏ đã build sẵn | Build lại từ đầu | Chạy **`npm run deploy:sync`** (`-SkipBuild`, `robocopy /MT:16` mất ~3–5s) |
| Muốn xem trước Fast Deploy sẽ làm gì | Chạy deploy mù | Chạy `pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -DryRun -SkipServiceRestart` |

### 1.1 Hai chế độ cốt lõi + chế độ `Auto`

| Chế độ | Lệnh chạy | Khi nào chạy | Thời gian thực tế | Cơ chế hoạt động |
| :--- | :--- | :--- | :--- | :--- |
| **Auto** *(mặc định)* | `npm run deploy:fast` | Mặc định hằng ngày | ~3–20s | Đọc `.fast-deploy-state.json` ở thư mục cài global + `git status` / `git diff` để tự chọn `Smart` hoặc `HotSync`. |
| **Smart** | `pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -Mode Smart` | Khi sửa UI (`src/app/`), API (`src/app/api/`), Engine (`open-sse/`), Store/Lib | ~15–30s *(hoặc ~4s nếu `-SkipBuild`)* | Build incremental giữ cache `.next-cli-build` trong khi service `:20128` **vẫn đang chạy** (zero downtime lúc build), chỉ dừng `:20128` vài giây để `robocopy /MT:16` đồng bộ sang `cli/app` -> target. Bỏ qua `node_modules` trừ khi `dependencies` hoặc `package-lock.json` thay đổi. |
| **HotSync** | `npm run deploy:hot` | Khi chỉ sửa MITM (`src/mitm/`), `cli/*`, `custom-server.js`, `public/*`, `src/lib/updater/*`, `backgroundTokenRefresh.js` | **~2–4s** | Bỏ qua Next.js build hoàn toàn. Nếu `src/mitm/*` hoặc `cli/scripts/buildMitm.js` đổi, tự chạy esbuild (`cli/scripts/buildMitm.js`, ~0.2s), copy trực tiếp runtime assets và xóa cache MITM runtime cũ. |
| **Sync Only** | `npm run deploy:sync` | Khi `cli/app` đã vừa build xong | **~3–5s** | Chạy `fast-deploy.ps1 -SkipBuild`: bỏ qua build, chỉ stop -> `robocopy /MT:16` -> restart -> health check `:20128`. |

> **HotSync Safety Guard:** Nếu bạn chạy `npm run deploy:hot` (`-Mode HotSync`) mà trong repo có file thuộc bucket `nextjs` (`src/app/`, `src/sse/`, `src/lib/`, `open-sse/`, v.v.) đã thay đổi, script sẽ **từ chối chạy với exit code `2`** để tránh lệch code UI/API với bản build cũ (trừ khi cố ý truyền thêm `-Force`).

### 1.2 Cách bộ phân loại `scripts/fast-deploy-classifier.mjs` chia nhóm file

- `deps`: `package-lock.json`, `cli/package-lock.json`, hoặc `package.json` khi SHA-256 phần `dependencies`/`optionalDependencies`/`cliDependencies` khác lần deploy trước.
- `mitm`: `src/mitm/*`, `cli/scripts/buildMitm.js`.
- `hotsync`: `cli/cli.js`, `cli/package.json`, `cli/src/*`, `cli/hooks/*`, `custom-server.js`, `public/*`, `src/lib/updater/*`, `open-sse/lib/deepseek-pow-worker.mjs`, `open-sse/lib/deepseek-pow-hash.js`, `src/sse/services/backgroundTokenRefresh.js`.
- `nonRuntime`: `tests/*`, `docs/*`, `scripts/*`, `cli/scripts/*`, `gitbook/*`, `.github/*`, file `*.md`, `*.log`, `*.pem`, `eslint.config.mjs`, `jsconfig.json`, `9router-*.tgz` -> không ép rebuild Next.js.
- `nextjs`: `src/app/*`, `src/sse/*`, `src/shared/*`, `src/store/*`, `src/lib/*`, `src/hooks/*`, `open-sse/*`, `i18n/*`, `next.config.mjs`, `postcss.config.mjs`, `src/app/globals.css`.

### 1.3 Bảng tham số đầy đủ của `scripts/fast-deploy.ps1`

```powershell
# Kiểm tra kế hoạch trước khi chạy thật (không dừng service, không sửa file)
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -DryRun -SkipServiceRestart

# Ép đồng bộ lại node_modules (khi mới npm install gói mới)
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -SyncDeps

# Ép HotSync bất chấp đang sửa file UI (chỉ dùng khi hiểu rõ hệ quả)
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -Mode HotSync -Force

# Dùng target tùy chọn & log riêng
pwsh -NoProfile -ExecutionPolicy Bypass -File scripts/fast-deploy.ps1 -TargetRoot "C:\path\to\9router" -LogFile "$env:TEMP\deploy.log"
```

| Cờ | Ý nghĩa |
| :--- | :--- |
| `-Mode Auto\|Smart\|HotSync` | Chọn chiến lược (mặc định `Auto`). |
| `-DryRun` | Chỉ in kế hoạch từ classifier (`resolvedMode`, số file theo bucket, cần build/sync deps không) rồi thoát. |
| `-SkipBuild` | Dùng luôn `cli/app` hiện có, bỏ qua `build-cli.js`. |
| `-SyncDeps` | Bắt buộc sync lại `cli/app/node_modules` -> target `node_modules`. |
| `-Force` | Bỏ qua HotSync Safety Guard khi có thay đổi `nextjs`. |
| `-SkipServiceRestart` | Không dừng/chạy lại Windows service `:20128` (hữu ích khi test `-DryRun` hoặc tự restart tay). |

### 1.4 Quy trình dừng/khởi động & bảo toàn dữ liệu khi Fast Deploy

1. **Dữ liệu an toàn:** `fast-deploy.ps1` chỉ ghi đè mã chạy ở `%APPDATA%\npm\node_modules\9router`, **không bao giờ chạm** tới DB thật (`%APPDATA%\9router\db\data.sqlite`), credentials, API keys hay `.env`.
2. **Làm mới MITM runtime:** sau khi sync, script tự xóa `%APPDATA%\9router\runtime\mitm\server.js` để `src/mitm/manager.js` nạp bản `server.js` mới nhất.
3. **Nâng quyền UAC:** nếu shell không phải Administrator và không truyền `-SkipServiceRestart`, script tự mở child process Elevated với `-SkipBuild` (vì build đã xong ở bước 5).
4. **PowerShell 5.1 native error rule:** trong `fast-deploy.ps1`, các lệnh `schtasks.exe` và `taskkill.exe` được bọc `$ErrorActionPreference = "Continue"` trong `try/finally` để không bị PowerShell 5.1 ném `NativeCommandError` khi tiến trình con vừa tắt kịp trước lúc kill.
5. **Khi nào cần quay về `cli:pack` + `scripts/install-local-tgz.ps1`:**
   - Máy chưa từng cài global `9router` tại `%APPDATA%\npm\node_modules\9router` (lỗi *"Thư mục đích không tồn tại"*).
   - Thay đổi `cli/package.json` `bin` hoặc cấu trúc cài đặt npm global mức OS.

### 1.5 Chạy Staging Production Độc Lập (Port `:20199`) Không Ảnh Hưởng Live (`:20128`)

Khi cần QA bản production (`npm run build` -> `.next/standalone`) mà vẫn giữ live `:20128` và Headroom `:8787` nguyên vẹn:
- `scripts/local-prod.ps1` hỗ trợ chạy `.next\standalone\custom-server.js` (`npm run local:prod` / `-SkipBuild` / `-Port`).
- Nếu chạy staging QA song song `:20128`, cấp port riêng (`PORT=20199`) và thư mục dữ liệu riêng (`DATA_DIR` tạm ngoài `%APPDATA%\9router`) và chạy qua `custom-server.js` (không dùng `next start` trần vì thiếu header `x-9r-real-ip` từ `custom-server.js`).

---

## Phần 2 — Kiến Trúc & Bản Đồ File Repo (`9router`)

### 2.1 Cấu trúc thư mục gốc

```text
d:\9router/
├── custom-server.js          # HTTP wrapper quanh Next standalone: gắn x-9r-real-ip, peer token, khởi động backgroundTokenRefresh
├── next.config.mjs           # Rewrites (/v1/* -> /api/v1/*), serverExternalPackages, output: "standalone"
├── package.json              # Scripts dev/build/local:prod/deploy:fast/deploy:hot/deploy:sync/lint/cli:pack/test
├── src/
│   ├── proxy.js              # Next.js 16 entrypoint proxy (xử lý Xiaomi Mimo session cookie + gọi dashboardGuard)
│   ├── dashboardGuard.js     # Auth gate dashboard & API; miễn auth cho /v1*, /api/v1*, /api/health, /api/auth/*
│   ├── instrumentation.js    # Next.js register(): log capture, model catalog override & sync
│   ├── app/
│   │   ├── layout.js         # RootLayout: fonts, ThemeProvider, bootstrap initializeApp, RuntimeI18nProvider, AgentationToolbar
│   │   ├── globals.css       # Design tokens "Obsidian Prism Glass" (Dark-only) + Tailwind CSS
│   │   ├── api/              # 192 API route handlers (auth, providers, combos, usage, token-saver, mitm, v1/*)
│   │   └── (dashboard)/      # Toàn bộ trang Dashboard dưới /dashboard/*
│   ├── sse/                  # Next-layer SSE handlers & quota/auth/routing/cacheAffinity services
│   ├── lib/                  # DB SQLite (src/lib/db/), shim localDb.js, OAuth providers, Headroom, Tunnel, Antigravity, Updater
│   ├── mitm/                 # HTTPS MITM Server (:443), CA certs, DNS /etc/hosts, handlers (antigravity/copilot/cursor/kiro)
│   ├── shared/               # Components dùng chung, Sidebar, hooks, constants, services (initializeApp, quotaAutoPing)
│   └── store/                # Zustand stores (settingsStore, providerStore, consoleDrawerStore, notificationStore...)
├── open-sse/                 # Engine proxy LLM độc lập (xem thêm open-sse/AGENTS.md)
│   ├── config/               # providers.js, providerModels.js, runtimeConfig.js, errorConfig.js, models.js
│   ├── handlers/             # chatCore.js (+ chatCore/*), embeddingsCore.js, imageGenerationCore.js, ttsCore.js, sttCore.js, search/*
│   ├── executors/            # Gọi upstream cho từng provider đặc thù (antigravity, codex, cursor, kiro, chatgpt-web...) + default.js
│   ├── translator/           # Dịch format Request/Response giữa OpenAI <-> Claude <-> Gemini <-> Responses <-> Kiro/Cursor
│   ├── rtk/                  # Token Saver pipeline (RTK filters, TOON, toolDedup, Headroom, Caveman, Ponytail, pxpipe)
│   ├── providers/            # Auto-generated registry/index.js, pricing.js, capabilities.js, catalogOverride.js
│   └── services/             # combo/ (rotation, failover, fusion, capabilities), usage/*, tokenRefresh/*, accountFallback.js
├── cli/                      # Gói npm CLI `9router` (`cli.js`, menu tương tác, Windows/macOS tray, scripts build-cli & buildMitm)
├── scripts/                  # fast-deploy.ps1, fast-deploy-classifier.mjs, local-prod.ps1, install-local-tgz.ps1, registry tools
└── tests/                    # Vitest suite (`vitest.config.js`), translator golden tests, unit/ (460+ file), __baseline__/
```

### 2.2 Bảng tra cứu nhanh theo tính năng (Feature-to-File Matrix)

Agent cần sửa hoặc điều tra tính năng nào -> đi thẳng vào cột tương ứng:

| Tính năng / Mảng | UI / Entry Frontend | API Route / Next Layer | Engine / Core Logic / DB | Test tiêu biểu (`tests/`) |
| :--- | :--- | :--- | :--- | :--- |
| **Chat / Responses Gateway** (`/v1/*`) | `src/app/api/v1/chat/completions/route.js`, `src/app/api/v1/responses/route.js` | `src/sse/handlers/chat.js`, `src/sse/services/model.js`, `src/sse/services/auth.js` | `open-sse/handlers/chatCore.js` (+ `chatCore/*`), `open-sse/translator/*`, `open-sse/executors/*` | `translator/golden-*.test.js`, `unit/anthropic-gateway-passthrough.test.js` |
| **Combos & Auto-Failover** | `src/app/(dashboard)/dashboard/combos/page.js` | `src/app/api/combos/*`, `src/sse/services/cacheAffinity.js` | `open-sse/services/combo.js`, `open-sse/services/combo/*`, `src/lib/db/repos/combosRepo.js` | `unit/codebuddy-block-backoff.test.js` |
| **Token Saver (6 tầng + Headroom :8787)** | `src/app/(dashboard)/dashboard/token-saver/` (`page.js`, `TokenSaverClient.js`, `TokenSaverFlowCircuit.js`, `TokenSaverImpactHero.js`, `TokenSaverSandbox.js`) | `src/app/api/headroom/*`, `src/app/api/token-saver/*`, `src/app/api/pxpipe/*` | `open-sse/rtk/index.js`, `toon.js`, `toolDedup.js`, `headroom.js`, `caveman.js`, `ponytail.js`, `src/lib/headroom/*`, `src/lib/tokenSaver/events.js` | `unit/buildOutputFilter.test.js`, `unit/caveman-prompts.test.js`, `unit/v05143-token-saver-telemetry.test.js` |
| **Bảng Quota (`FleetDeck`)** | `src/app/(dashboard)/dashboard/quota/` (`page.js`, `FleetDeck.js`, `components/*`) | `src/app/api/usage/[connectionId]/route.js`, `src/app/api/oauth/antigravity/refresh-all/route.js` | `open-sse/services/usage/*`, `src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/*` (`utils.js` barrel) | `unit/v05142-quota-telemetry.test.js`, `unit/provider-limits-utils.test.js`, `unit/quota-summary-warmup.test.js` |
| **Thống kê & Usage Logs** | `src/app/(dashboard)/dashboard/usage/page.js`, `src/shared/components/UsageStats.js`, `components/OverviewCards.js`, `ProviderTopology.js`, `RequestDetailsTab.js`, `UsageEfficiencyPanel.js` | `src/app/api/usage/*` (`stats`, `chart`, `history`, `stream`, `request-logs`, `request-details`) | `src/lib/usageDb.js`, `src/lib/db/repos/usageRepo.js`, `src/lib/db/repos/requestDetailsRepo.js`, `src/lib/db/repos/errorEventsRepo.js` | `unit/request-detail-token-display.test.js`, `unit/cached-token-usage.test.js` |
| **Proxy MITM (`:443`)** | `src/app/(dashboard)/dashboard/mitm/` (`MitmPageClient.js`, `MitmFlowCircuit.js`) | `src/app/api/cli-tools/antigravity-mitm/*` | `src/mitm/manager.js`, `src/mitm/server.js`, `src/mitm/handlers/*`, `src/mitm/cert/*`, `src/mitm/dns/*`, `src/lib/mitmAliasCache.js` | `unit/antigravity-mitm.test.js`, `unit/antigravity-ide-version.test.js` |
| **Antigravity Accounts & Warmup** | `src/app/(dashboard)/dashboard/providers/[id]/`, `src/app/(dashboard)/dashboard/antigravity/AntigravityCommandCenter.js` | `src/app/api/oauth/antigravity/*`, `src/app/api/antigravity/plugins/*` | `src/lib/antigravity/*`, `open-sse/executors/antigravity.js`, `src/sse/services/antigravityQuota.js` | `unit/antigravity-backend.test.js`, `unit/antigravity-quota-routing.test.js` |
| **Providers, OAuth & Catalog** | `src/app/(dashboard)/dashboard/providers/*` | `src/app/api/providers/*`, `src/app/api/oauth/[provider]/[action]/route.js`, `src/app/api/models/*` | `src/lib/oauth/providers/*`, `open-sse/config/providers.js`, `open-sse/config/providerModels.js`, `open-sse/providers/capabilities.js`, `open-sse/providers/pricing.js` | `unit/capabilities.test.js`, `__baseline__/verify-providers.mjs` |
| **Database SQLite & Settings** | `src/app/(dashboard)/dashboard/profile/page.js` | `src/app/api/settings/*`, `src/app/api/keys/*` | `src/lib/localDb.js` (re-export shim) -> `src/lib/db/index.js`, `schema.js`, `driver.js`, `migrate.js`, `repos/*` | `unit/v05140-routing-db.test.js` |
| **Auth, Security & Peer Trust** | Login & SAML/OIDC flows | `src/app/api/auth/*` (`login`, `oidc`, `saml`) | `custom-server.js`, `src/dashboardGuard.js`, `src/proxy.js`, `src/lib/auth/*` | `unit/dashboard-guard.test.js`, `unit/custom-server-peer-headers.test.js`, `auth/saml.test.js` |
| **CLI, Tray & Fast Deploy** | — | `src/app/api/version/update/route.js` -> `src/lib/updater/autoUpdateService.js` | `cli/cli.js`, `cli/src/*`, `cli/scripts/build-cli.js`, `cli/scripts/buildMitm.js`, `scripts/fast-deploy*` | `unit/fast-deploy.test.js`, `unit/cli-build-artifacts.test.js`, `unit/standalone-assets.test.js` |

### 2.3 Luồng đi của 1 LLM Chat Request từ Client -> Upstream

1. **Client gọi Endpoint chuẩn** (`/v1/chat/completions`, `/v1/messages`, `/v1/responses`, `/responses`, `/codex/*`, `/v1beta/*`).
2. **Rewrite & Guard:** `next.config.mjs` rewrite về `/api/v1/*` hoặc `/api/v1beta/*`; `src/proxy.js` -> `src/dashboardGuard.js` cho phép prefix công khai đi qua vì tầng Gateway tự xác thực Bearer/API key.
3. **Gateway Handler (`src/sse/handlers/chat.js`):** kiểm tra API key (`enforceKeyAccess`), giải quyết Combo (`handleComboChat` / `handleFusionChat` hoặc single model), áp dụng `cacheAffinity` + chọn credential tài khoản khả dụng (`getProviderCredentials`).
4. **Core Pipeline (`open-sse/handlers/chatCore.js`):**
   - Phát hiện client tool (`clientDetector.js`) & native passthrough.
   - **Token Saver Pipeline (`open-sse/rtk/`):** `compressMessages` (RTK filters trên `tool_result`) -> `compressToonInMessages` (TOON) -> `dedupeToolResultsInMessages` -> `compressWithHeadroom` (`:8787`) -> `compressWithPxpipe` -> `injectCaveman` / `injectPonytail` / `injectCustomPrompt`.
   - Dịch định dạng nguồn -> đích (`open-sse/translator/index.js`), cân chỉnh thinking (`thinkingUnified.js`) & cache breakpoints Claude (`anchorClaudeCache`).
5. **Upstream Executor (`open-sse/executors/index.js`):** gọi provider tương ứng (hoặc `default.js`), xử lý retry/refresh token 401 (`tokenRefresh.js`), đếm token & lưu usage + request detail (`src/lib/usageDb.js`, `errorEventsRepo.js`, `tokenSaver/events.js`).

---

## Phần 3 — Sổ Tay Tăng Tốc Cho AI Agent (`Agent Playbook`)

### 3.1 Cách định vị & đọc file cực nhanh

1. **Đừng quét toàn repo:** mở ngay bảng **2.2 Feature-to-File Matrix** ở trên (hoặc `open-sse/AGENTS.md` khi làm trong `open-sse/`) để nhắm thẳng đúng folder/file.
2. **Tận dụng barrel & shim chuẩn:**
   - DB operations nằm tập trung qua `src/lib/localDb.js` -> thực chất trỏ sang `src/lib/db/index.js` -> sửa chi tiết bảng/query nằm trong `src/lib/db/repos/*.js` và `schema.js`.
   - Quota parsers & formatters nằm trong `src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils/` và được xuất qua barrel `ProviderLimits/utils.js` (dùng chung cho cả `FleetDeck`, `AntigravityCommandCenter` và hơn 10 unit tests).
3. **Tránh nhầm tên file gần giống:**
   - `src/app/(dashboard)/dashboard/usage/components/ProviderLimits/components/ProviderLimitCard.js` là component đang dùng (file cũ ngoài `ProviderLimits/` đã được dọn bỏ).
   - `open-sse/services/combo.js` + `combo/*` là hệ thống combo thật (`open-sse/services/compact.js` cũ đã được xóa).
   - `open-sse/handlers/chatCore.js` xử lý cả `/v1/chat/completions`, `/v1/messages`, `/v1/responses`, `/v1/responses/compact` (`responsesHandler.js` cũ đã được xóa).

### 3.2 Lệnh Test, Lint & Kiểm Chứng Đúng Chuẩn

> **Cảnh báo Vitest quan trọng:** Root repo **không** dùng `vitest.config`. Toàn bộ cấu hình alias (`@/` -> `src/`, `open-sse/` -> `open-sse/`) nằm ở `tests/vitest.config.js`. Không chạy `npx vitest run` ở root!

```bash
# Chạy đúng 1 hoặc vài file unit test liên quan (nhanh, an toàn Windows)
npm --prefix tests test -- --maxWorkers=2 unit/fast-deploy.test.js
npm --prefix tests test -- --maxWorkers=2 unit/v05142-quota-telemetry.test.js unit/v05141-outcome-headroom.test.js

# Chạy toàn bộ test suite (lưu ý: đối chiếu baseline known-fails trong tests/__baseline__/known-fails.txt)
npm test

# Kiểm tra cú pháp nhanh Node ESM
node --check scripts/fast-deploy-classifier.mjs

# Kiểm tra ESLint chỉ trên các file vừa sửa (khuyến nghị!)
npx eslint src/app/(dashboard)/dashboard/quota/FleetDeck.js
```

- **Lưu ý về `npm run lint`:** Lệnh toàn cục `npm run lint` (`eslint src open-sse`) hiện tồn tại sẵn lỗi/cảnh báo pre-existing của upstream (`react-hooks/set-state-in-effect`, `import/no-anonymous-default-export`). Vì vậy, hãy chạy `npx eslint <file-vua-sua>` để xác nhận thay đổi của bạn sạch 100%, thay vì tưởng nhầm lỗi pre-existing là do code mới gây ra.
- **Lưu ý về `providers/registry/index.js`:** Đây là file **auto-generated**. Khi thêm provider mới vào `open-sse/providers/registry/{id}.js`, hãy cập nhật bằng `scripts/migrate-registry.mjs` hoặc `scripts/injectDisplayToRegistry.mjs`, không sửa tay lộn xộn.
- **Lưu ý về `AGENTS.md`:** File `AGENTS.md` ở root chứa cặp thẻ managed `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` do `next dev` (`node_modules/next/dist/server/lib/generate-agent-files.js`) tự quản lý. Chỉ chỉnh phần **bên ngoài** (bên dưới) khối marker đó.

---

## Phần 4 — Vệ Sinh Repo, Cache & Quy Tắc Đóng Gói

### 4.1 Phân loại thư mục build/cache (Giữ vs Xóa)

| Thư mục / File | Kích thước điển hình | Vai trò | Hành động đúng |
| :--- | :--- | :--- | :--- |
| `.next-cli-build/` | ~960 MB | Cache incremental Turbopack cho `cli/scripts/build-cli.js` (`NINEROUTER_INCREMENTAL=1`) | **GIỮ** để `npm run deploy:fast` đạt tốc độ ~15–25s |
| `cli/app/` | ~106 MB | Bản standalone + `server.js` MITM vừa build sẵn để copy sang target | **GIỮ** để `deploy:hot` / `deploy:sync` chạy ~3–5s |
| `.next/standalone/` | ~598 MB | Bản build phục vụ `npm run local:prod` và staging QA `:20199` | **GIỮ** nếu còn dùng `local:prod`; xóa nếu không test standalone tại repo |
| `.next/dev/` & `.next/cache/` | ~1.5–2.1 GB | Cache compile của `npm run dev` (`next dev`) — phình rất nhanh, không dùng cho `fast-deploy` | **AN TOÀN ĐỂ XÓA** khi không chạy `next dev` |
| `.dev-data/` | ~1–5 MB | Dữ liệu SQLite/catalog tạm sinh ra khi chạy dev local | **AN TOÀN ĐỂ XÓA** khi reset môi trường dev |
| `cli/.build-home/` | < 1 MB | Thư mục `HOME`/`USERPROFILE` giả lập khi `build-cli.js` chạy `npm ci/install` | **AN TOÀN ĐỂ XÓA** (tự tạo lại khi build) |
| `9router-*.tgz` cũ | ~32–57 MB / file | Gói cài offline của các phiên bản cũ đã qua | **XÓA BẢN CŨ**, chỉ giữ 1 bản `.tgz` khớp bản live mới nhất để rollback |

### 4.2 Tóm tắt các hạng mục rác đã được rà soát & loại bỏ

Trong đợt vệ sinh repo ngày 29/11/2026:
- **Giải phóng ~2,480 MB (~2.42 GB) cache & tarball cũ:** 10 bản `9router-0.5.128.tgz` .. `9router-0.5.141.tgz` (giữ `9router-0.5.142.tgz`), `.next/dev`, `.next/cache`, `.dev-data`, `cli/.build-home`.
- **Loại bỏ 13 file dead code / script mồ côi (0 tham chiếu hoạt động):**
  - UI cũ không còn import: `AnimatedBackground.js`, `DonateModal.js`, `FloatingBottomDock.js`, `PassthroughModelsSection.js`, `ProviderLimits/ProviderLimitCard.js`, `ProviderLimits/QuotaProgressBar.js`.
  - Backend/OAuth/RTK legacy thừa: `src/lib/oauth/utils/banner.js`, `open-sse/handlers/responsesHandler.js`, `open-sse/rtk/registry.js`, `open-sse/services/compact.js`, `open-sse/utils/claudeToolTypeSelfCheck.mjs`.
  - Script dev ad-hoc cũ: `scripts/benchmark-latency.js`, `scripts/test-combo-autoswitch.mjs`.
- **Quy tắc chống phình bundle CLI:** Mọi tài liệu `.md` hướng dẫn mới đặt ở root cần được liệt kê trong `nonRuntimeEntries` của `cli/scripts/build-cli.js` (hiện đã gồm `9ROUTER_HANDBOOK.md`, `AGENTS.md`, `CLAUDE.md`, `HD_CAI_DAT_VA_CAP_NHAT.md`, `README.md`, `CHANGELOG.md`, `DOCKER.md`) và khớp mẫu bỏ qua của `NON_RUNTIME_REGEX` trong `scripts/fast-deploy-classifier.mjs`.

---

## Phần 5 — Nhật Ký Lỗi Tái Phạm & Quy Tắc Bắt Buộc Để Không Mắc Lại

Mục này ghi lại các sự cố thực tế đã từng gặp để Agent và Operator **tránh lặp lại hoàn toàn**:

### 5.1 Vỡ giao diện HTTP `500` / `ChunkLoadError` sau khi deploy live (`:20128`)
- **Sai lầm đã gặp:** Đồng bộ `cli/app` vào `%APPDATA%\npm\node_modules\9router\app` bằng `-SkipServiceRestart` hoặc mở `Start-Process` nền (bị Windows Job Object ngắt khi tool exit), khiến tiến trình Node `:20128` cũ vẫn sống với manifest cũ trong RAM và trả về `<link>`/`<script>` tới chunk CSS/JS cũ đã bị xóa -> trang trắng trơn không CSS (`500`).
- **Cách làm đúng bắt buộc:**
  1. Luôn để `scripts/fast-deploy.ps1` restart `:20128` trực tiếp, hoặc trong updater (`scripts/install-9router.ps1`, `src/lib/updater/updater.js`) phải xóa `app/.next-cli-build/static` và `app/.next-cli-build/server` ngay trước khi giải nén `tar -xzf`.
  2. Sau khi deploy, kiểm tra `Get-NetTCPConnection -LocalPort 20128 -State Listen` để xác nhận **PID mới** đã lên và mở browser kiểm tra `200 OK` cho `/_next/static/chunks/*.css` + `*.js`.

### 5.2 Mất model `[9Router]` hoặc model AIStudio2API trong app Antigravity (`lúc có lúc không`)
- **Sai lầm đã gặp:** Đặt guard `isAutoFailSafeEnabled()` chặn trước `isFetchAvailableModelsRequest` / `isCountTokensRequest` trong `src/mitm/server.js`, để nguyên header `if-none-match`/`if-modified-since` hoặc `accept-encoding: zstd` khiến upstream trả `304`/payload không giải mã được, hoặc đọc `custom-models.json` rỗng mà không fallback về danh sách mặc định.
- **Cách làm đúng bắt buộc:**
  1. Giữ intercept `:fetchAvailableModels` và `:countTokens` **nằm trên** block fail-safe của `src/mitm/server.js`; luôn strip `if-none-match`, `if-modified-since` và ép `accept-encoding: gzip, br`.
  2. Khi cập nhật model mặc định (`antigravityCatalog.js`, `open-sse/providers/registry/aistudio2api.js`), phải inject vào **tất cả** `agentModelSorts[].groups[0]`, giữ fallback `DEFAULT_ANTIGRAVITY_9ROUTER_MODELS` trong `dbReader.js` / `mitmAliasCache.js`, đồng bộ `cli/app/src/mitm/*.js` sang `%APPDATA%\9router\runtime\mitm\`, và **khởi động lại MITM `:443`**.

### 5.3 Đóng gói `.tgz` bị phình dung lượng & cập nhật chậm trên Windows
- **Sai lầm đã gặp:** Để file `.zip` (installer cũ) ở thư mục gốc repo mà `next.config.mjs` chỉ chặn `./*.tgz`, giữ nguyên 248 file `.nft.json` (`39.1 MB`), giữ biến thể `sql.js` không dùng (`asm`, `worker`, `inline`, `browser` — 2 bản trùng `14.76 MB`), dùng `fs`/`spawn` động không gắn `/*turbopackIgnore: true*/`, và chạy `npm i -g` giải nén hàng nghìn file qua Node.js stream.
- **Cách làm đúng bắt buộc:**
  1. Không để file `.zip`/`.tgz` tạm ở thư mục gốc trước khi build; kiểm tra `next.config.mjs` (`outputFileTracingExcludes`) chặn cả `./*.zip` và `./*.tgz`.
  2. Dùng `/*turbopackIgnore: true*/` cho `fs.existsSync`/`spawn` đường dẫn ngoài repo trong `open-sse/` để Turbopack không trace toàn bộ repo.
  3. Phát hành GitHub Release qua `npm --prefix cli run pack:cli` luôn đẩy đủ **3 asset**: `9router-<version>.tgz`, `9router.tgz`, và `9router-patch.tgz` (gói delta bỏ `node_modules` từ `cli/scripts/pack-patch.js` để `install-9router.ps1` / `updater.js` giải nén nhanh qua `tar -xzf` khi `.fast-build-deps.sha256` không đổi).

### 5.4 Lỗi chạy Vitest & ESLint sai ngữ cảnh
- **Sai lầm đã gặp:** Chạy `npx vitest run` trực tiếp không truyền `--config tests/vitest.config.js` (mất alias `@/` và `open-sse/`), hoặc chạy `npm --prefix tests test` trên máy có `vitest` lệch giữa root và `tests/`, hoặc chạy `npm run lint` toàn cục rồi nhầm lỗi pre-existing của upstream.
- **Cách làm đúng bắt buộc:**
  - Test từ root bằng: `npx vitest run --config tests/vitest.config.js --maxWorkers=2 tests/unit/<file>.test.js`
  - Lint riêng file đã sửa bằng: `npx eslint <file1> <file2> ...`

### 5.5 AI Watchdog báo lỗi giả & Lệch giao diện Smoked Frosted Glass
- **Sai lầm đã gặp:** Dùng `getRecentLogs()` (chuỗi log text thô) làm nguồn dữ liệu cho `collector.js`, truyền lẫn `since` và `sinceMs` vào `errorEventsRepo.js`, vẽ histogram không downsample làm tràn cột ngang, hoặc chừa background đen đặc (`bg-black/25`) / viền xanh neon (`#3be398`) / viền focus đôi trên Sidebar.
- **Cách làm đúng bắt buộc:**
  - Mọi thay đổi ở `src/lib/watchdog/` phải vượt qua `tests/unit/watchdog-system.test.js` và xóa báo cáo giả cũ bằng `DELETE /api/watchdog/reports` nếu cần.
  - Mọi UI mới tuân thủ bảng màu Smoked Frosted Glass (`--glass-well-bg`, Dusk Violet `#8b5cf6`, Slate Indigo `#6366f1`, không xanh lá chói), giới hạn cột biểu đồ (`MAX_BARCODE_BINS = 56` + `overflow-hidden min-w-0`), và luôn xác minh render thực tế trên `http://localhost:20128` bằng browser subagent (kiểm tra `0` console error và `HTTP 200` mọi asset).
