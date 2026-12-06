import { Button, Input } from "@/shared/components";
import Modal from "@/shared/components/Modal";

export default function LocalModeCard({
  locale,
  onOpenLanguage,
  dbLoading,
  dbStatus,
  dbAuth,
  setDbAuth,
  openExportAuthModal,
  closeDbAuthModal,
  handleDbAuthConfirm,
  handleImportDatabase,
  importFileRef,
}) {
  return (
    <>
      {/* Local Mode & Database Backup Bento Card */}
      <section className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="size-11 rounded-xl border border-emerald-400/30 bg-gradient-to-br from-emerald-400/20 to-sky-400/10 text-emerald-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-2xl">computer</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-50 truncate">
                  Chế độ Cục bộ (Local Mode)
                </h2>
                <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-400/12 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 shrink-0">
                  ONLINE
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 truncate">
                Đang vận hành trực tiếp trên máy của bạn
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 pt-3 border-t border-white/10">
          <div className="glass-well flex flex-col sm:flex-row sm:items-center sm:justify-between p-3.5 rounded-xl gap-2">
            <div>
              <p className="font-semibold text-xs uppercase tracking-wider text-slate-400">
                Đường dẫn Cơ sở dữ liệu
              </p>
              <p className="mt-1 text-xs sm:text-sm text-sky-300 font-mono break-all">
                ~/.9router/db/data.sqlite
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10.5px] text-slate-300 self-start sm:self-center">
              <span className="material-symbols-outlined text-[13px] text-sky-400">database</span>
              SQLite
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button
              variant="secondary"
              icon="download"
              onClick={openExportAuthModal}
              loading={dbLoading}
              className="w-full sm:w-auto"
            >
              Tải bản sao lưu
            </Button>
            <Button
              variant="outline"
              icon="upload"
              onClick={() => importFileRef.current?.click()}
              disabled={dbLoading}
              className="w-full sm:w-auto"
            >
              Nhập bản sao lưu
            </Button>
            <input
              ref={importFileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportDatabase}
            />
          </div>

          {dbStatus?.message && (
            <p
              className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                dbStatus.type === "error"
                  ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              }`}
            >
              {dbStatus.message}
            </p>
          )}
        </div>

        {/* Language Quick Selector */}
        <div className="pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onOpenLanguage}
            className="glass-well flex items-center justify-between w-full px-3.5 py-3 rounded-xl hover:border-sky-400/40 transition-colors cursor-pointer"
            data-i18n-skip="true"
          >
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg border border-sky-400/30 bg-sky-400/12 text-sky-300 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[18px]">language</span>
              </div>
              <div className="text-left">
                <p className="text-sm font-semibold text-slate-100">Ngôn ngữ giao diện</p>
                <p className="text-xs text-slate-400">Chọn ngôn ngữ hiển thị cho hệ thống</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.11] bg-white/[0.06] px-2.5 py-1 font-mono text-xs font-medium text-text-main shrink-0">
              <span>{(locale || "vi").toUpperCase()}</span>
              <span className="text-text-subtle">·</span>
              <span className="font-sans">
                {locale === "en" ? "English" : "Tiếng Việt"}
              </span>
            </span>
          </button>
        </div>
      </section>

      {/* Database Auth Modal */}
      {dbAuth && (
        <Modal
          isOpen={dbAuth.open}
          onClose={closeDbAuthModal}
          title="Xác nhận mật khẩu"
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={closeDbAuthModal} disabled={dbLoading}>
                Hủy
              </Button>
              <Button
                variant="primary"
                onClick={handleDbAuthConfirm}
                loading={dbLoading}
                disabled={!dbAuth.password}
              >
                Xác nhận
              </Button>
            </>
          }
        >
          <p className="text-slate-400 mb-3 text-sm">
            Nhập mật khẩu hiện tại để {dbAuth.mode === "export" ? "xuất" : "nhập"} dữ liệu sao lưu.
          </p>
          <Input
            type="password"
            value={dbAuth.password}
            onChange={(e) => setDbAuth((s) => ({ ...s, password: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && dbAuth.password) handleDbAuthConfirm();
            }}
            placeholder="Mật khẩu hiện tại"
            autoFocus
          />
        </Modal>
      )}
    </>
  );
}
