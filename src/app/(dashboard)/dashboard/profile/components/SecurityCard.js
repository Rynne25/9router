import { Button, Toggle, Input } from "@/shared/components";

export default function SecurityCard({
  requireLogin,
  hasPassword,
  loading,
  onToggleRequireLogin,
  passwords,
  setPasswords,
  passLoading,
  passStatus,
  onPasswordChange,
}) {
  return (
    <section className="glass-panel rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl border border-sky-400/30 bg-gradient-to-br from-sky-400/20 to-indigo-500/15 text-sky-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">shield</span>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-50">Bảo mật & Xác thực</h3>
            <p className="text-xs text-slate-400">Kiểm soát truy cập trang quản trị</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
            requireLogin
              ? "border-emerald-400/35 bg-emerald-400/12 text-emerald-300"
              : "border-amber-400/35 bg-amber-400/12 text-amber-300"
          }`}
        >
          {requireLogin ? "ĐANG BẬT" : "MỞ"}
        </span>
      </div>

      <div className="glass-well flex items-start sm:items-center justify-between gap-4 rounded-xl p-3.5">
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm text-slate-100">Yêu cầu đăng nhập</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Khi BẬT, cần nhập mật khẩu để mở bảng điều khiển. Khi TẮT, truy cập trực tiếp.
          </p>
        </div>
        <Toggle
          checked={requireLogin === true}
          onChange={onToggleRequireLogin}
          disabled={loading}
        />
      </div>

      {requireLogin === true && (
        <form onSubmit={onPasswordChange} className="glass-well flex flex-col gap-3.5 rounded-xl p-4">
          {hasPassword && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Mật khẩu hiện tại
              </label>
              <Input
                type="password"
                placeholder="Nhập mật khẩu hiện tại"
                value={passwords.current}
                onChange={(e) => setPasswords((prev) => ({ ...prev, current: e.target.value }))}
                required
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">Mật khẩu mới</label>
              <Input
                type="password"
                placeholder="Nhập mật khẩu mới"
                value={passwords.new}
                onChange={(e) => setPasswords((prev) => ({ ...prev, new: e.target.value }))}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Xác nhận mật khẩu
              </label>
              <Input
                type="password"
                placeholder="Nhập lại mật khẩu mới"
                value={passwords.confirm}
                onChange={(e) => setPasswords((prev) => ({ ...prev, confirm: e.target.value }))}
                required
              />
            </div>
          </div>

          {passStatus?.message && (
            <p
              className={`rounded-lg border px-3 py-2 text-xs ${
                passStatus.type === "error"
                  ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                  : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
              }`}
            >
              {passStatus.message}
            </p>
          )}

          <div className="pt-1">
            <Button type="submit" variant="primary" loading={passLoading} className="w-full sm:w-auto">
              {hasPassword ? "Cập nhật mật khẩu" : "Đặt mật khẩu"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
