"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button, Input, Select, Toggle } from "@/shared/components";
import { AI_PROVIDERS, AUTH_METHODS } from "@/shared/constants/config";

const providerOptions = Object.values(AI_PROVIDERS).map((p) => ({
  value: p.id,
  label: p.name,
}));

const authMethodOptions = Object.values(AUTH_METHODS).map((m) => ({
  value: m.id,
  label: m.name,
}));

export default function NewProviderPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    provider: "",
    authMethod: "api_key",
    apiKey: "",
    displayName: "",
    isActive: true,
  });
  const [errors, setErrors] = useState({});

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const validate = () => {
    const newErrors = {};
    if (!formData.provider) newErrors.provider = "Vui lòng chọn nhà cung cấp";
    if (formData.authMethod === "api_key" && !formData.apiKey) {
      newErrors.apiKey = "API Key là bắt buộc";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const response = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        router.push("/dashboard/providers");
      } else {
        const data = await response.json();
        setErrors({ submit: data.error || "Tạo kết nối thất bại" });
      }
    } catch {
      setErrors({ submit: "Đã xảy ra lỗi. Vui lòng thử lại." });
    } finally {
      setLoading(false);
    }
  };

  const selectedProvider = AI_PROVIDERS[formData.provider];

  return (
    <div className="max-w-2xl mx-auto flex flex-col gap-5">
      <div>
        <Link
          href="/dashboard/providers"
          className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-text-muted hover:border-sky-400/40 hover:text-sky-300 transition-colors mb-4"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Quay lại Nhà cung cấp</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-text-main">Thêm nhà cung cấp mới</h1>
        <p className="text-sm text-text-muted mt-1">
          Cấu hình nhà cung cấp AI mới để sử dụng cho các ứng dụng và combo định tuyến.
        </p>
      </div>

      <div className="glass-panel-elevated rounded-2xl p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <Select
            label="Nhà cung cấp"
            options={providerOptions}
            value={formData.provider}
            onChange={(e) => handleChange("provider", e.target.value)}
            placeholder="Chọn nhà cung cấp"
            error={errors.provider}
            required
          />

          {selectedProvider && (
            <div className="glass-well rounded-xl p-3.5 flex items-center gap-3">
              <div className="size-10 rounded-xl flex items-center justify-center border border-white/10 bg-white/5">
                <span
                  className="material-symbols-outlined text-xl"
                  style={{ color: selectedProvider.color }}
                >
                  {selectedProvider.icon}
                </span>
              </div>
              <div>
                <p className="text-sm font-medium text-text-main">{selectedProvider.name}</p>
                <p className="text-xs text-text-muted">Nhà cung cấp đã chọn</p>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <label className="text-xs font-medium text-text-muted">
              Phương thức xác thực <span className="text-rose-400">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {authMethodOptions.map((method) => {
                const active = formData.authMethod === method.value;
                return (
                  <button
                    key={method.value}
                    type="button"
                    onClick={() => handleChange("authMethod", method.value)}
                    className={`flex items-center justify-center gap-2 p-3.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? "border-sky-400/55 bg-sky-400/12 text-sky-300 shadow-[0_0_16px_-6px_rgba(56,189,248,0.45)]"
                        : "glass-well text-text-muted hover:border-sky-400/35 hover:text-text-main"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {method.value === "api_key" ? "key" : "lock"}
                    </span>
                    <span className="text-sm font-medium">{method.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {formData.authMethod === "api_key" && (
            <Input
              label="API Key"
              type="password"
              placeholder="Nhập API Key của bạn"
              value={formData.apiKey}
              onChange={(e) => handleChange("apiKey", e.target.value)}
              error={errors.apiKey}
              hint="API Key sẽ được mã hóa và lưu trữ an toàn."
              required
            />
          )}

          {formData.authMethod === "oauth2" && (
            <div className="glass-well rounded-xl p-4">
              <p className="text-xs text-text-muted mb-3">
                Liên kết tài khoản của bạn bằng xác thực OAuth.
              </p>
              <Button type="button" variant="secondary" icon="link">
                Kết nối qua OAuth
              </Button>
            </div>
          )}

          <Input
            label="Tên hiển thị"
            placeholder="vd: Production API, Dev Environment"
            value={formData.displayName}
            onChange={(e) => handleChange("displayName", e.target.value)}
            hint="Tùy chọn. Tên gợi nhớ để phân biệt cấu hình này."
          />

          <div className="glass-well rounded-xl p-3.5">
            <Toggle
              checked={formData.isActive}
              onChange={(checked) => handleChange("isActive", checked)}
              label="Kích hoạt"
              description="Bật nhà cung cấp này để sẵn sàng phục vụ định tuyến"
            />
          </div>

          {errors.submit && (
            <div className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-400/35 text-rose-300 text-xs">
              {errors.submit}
            </div>
          )}

          <div className="flex gap-3 pt-4 border-t border-white/10">
            <Link href="/dashboard/providers" className="flex-1">
              <Button type="button" variant="ghost" fullWidth>
                Hủy
              </Button>
            </Link>
            <Button type="submit" loading={loading} fullWidth className="flex-1">
              Tạo nhà cung cấp
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
