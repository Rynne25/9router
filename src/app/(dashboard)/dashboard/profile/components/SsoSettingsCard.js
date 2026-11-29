import { Button, Input } from "@/shared/components";
import { cn } from "@/shared/utils/cn";

export default function SsoSettingsCard({ settings, loading, ssoConfig }) {
  const {
    ssoTypeTab,
    setSsoTypeTab,
    oidcExpanded,
    setOidcExpanded,
    oidcForm,
    updateOidcForm,
    oidcClientSecret,
    setOidcClientSecret,
    oidcStatus,
    oidcLoading,
    oidcTestLoading,
    oidcTestStatus,
    saveOidcSettings,
    testOidcConnection,
    samlForm,
    updateSamlForm,
    samlStatus,
    setSamlStatus,
    samlLoading,
    samlTestLoading,
    samlTestStatus,
    showSamlGuide,
    setShowSamlGuide,
    idpMetadataFileRef,
    certFileRef,
    handleIdpMetadataUpload,
    handleCertFileUpload,
    saveSamlSettings,
    testSamlConnection,
    oidcRedirectUri,
    samlAcsUrl,
    samlMetadataUrl,
  } = ssoConfig;

  return (
    <section className="glass-panel rounded-2xl p-5 space-y-4">
      <button
        type="button"
        onClick={() => setOidcExpanded((v) => !v)}
        className="w-full flex items-center gap-3 text-left cursor-pointer"
      >
        <div className="size-10 rounded-xl border border-indigo-400/30 bg-indigo-500/12 text-indigo-300 flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]">lock_open</span>
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-bold text-slate-50">Đăng nhập một lần (SSO)</h3>
          <p className="text-xs text-slate-400">
            {settings?.authMode === "sso" || settings?.authMode === "oidc" || settings?.authMode === "saml"
              ? `${settings?.ssoType === "saml" ? "SAML 2.0" : "OIDC"} SSO đang hoạt động`
              : settings?.authMode === "both"
                ? `Mật khẩu + ${settings?.ssoType === "saml" ? "SAML 2.0" : "OIDC"} cùng hoạt động`
                : "Tùy chọn SSO qua Okta, Entra ID, Keycloak hoặc OIDC"}
          </p>
        </div>
        <span className="material-symbols-outlined text-slate-400 shrink-0">
          {oidcExpanded ? "expand_less" : "expand_more"}
        </span>
      </button>

      {oidcExpanded && (
        <div className="flex flex-col gap-4 pt-3 border-t border-white/10">
          <p className="text-xs text-slate-400">
            Thiết lập Single Sign-On (SSO) doanh nghiệp qua chuẩn SAML 2.0 hoặc OpenID Connect (OIDC).
          </p>

          {/* SSO Protocol Switcher Tabs */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Giao thức SSO
            </label>
            <div className="glass-well flex p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setSsoTypeTab("saml")}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-lg font-semibold text-xs transition-all text-center cursor-pointer",
                  ssoTypeTab === "saml"
                    ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-[0_0_12px_rgba(56,189,248,0.28)]"
                    : "text-slate-400 hover:text-slate-100"
                )}
              >
                SAML 2.0
              </button>
              <button
                type="button"
                onClick={() => setSsoTypeTab("oidc")}
                className={cn(
                  "flex-1 py-1.5 px-3 rounded-lg font-semibold text-xs transition-all text-center cursor-pointer",
                  ssoTypeTab === "oidc"
                    ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-[0_0_12px_rgba(56,189,248,0.28)]"
                    : "text-slate-400 hover:text-slate-100"
                )}
              >
                OIDC
              </button>
            </div>
          </div>

          {/* Auth Mode selection */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Chế độ xác thực (Auth Mode)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  value: "password",
                  title: "Chỉ mật khẩu",
                  desc: "Dùng đăng nhập mật khẩu truyền thống.",
                },
                {
                  value: "sso",
                  title: `${ssoTypeTab === "saml" ? "SAML" : "OIDC"} thuần`,
                  desc: "Bắt buộc đăng nhập qua SSO.",
                },
                {
                  value: "both",
                  title: "Cả hai phương thức",
                  desc: "Cho phép đăng nhập bằng mật khẩu hoặc SSO.",
                },
              ].map((option) => {
                const currentMode = oidcForm.authMode;
                const active =
                  option.value === "password"
                    ? currentMode === "password"
                    : option.value === "sso"
                      ? currentMode === "sso" || currentMode === "saml" || currentMode === "oidc"
                      : currentMode === "both";
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => updateOidcForm("authMode", option.value)}
                    className={cn(
                      "text-left rounded-xl border p-3 transition-colors cursor-pointer",
                      active
                        ? "border-sky-400/50 bg-sky-400/12 shadow-[0_0_12px_rgba(56,189,248,0.18)]"
                        : "glass-well hover:border-white/20"
                    )}
                    disabled={loading || oidcLoading || samlLoading}
                  >
                    <p className="font-semibold text-xs sm:text-sm text-slate-100">{option.title}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{option.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {ssoTypeTab === "saml" ? (
            /* SAML Configuration Panel */
            <div className="flex flex-col gap-4 pt-2 border-t border-white/10">
              {/* IdP Setup Guidelines Banner */}
              <div className="glass-well rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowSamlGuide((prev) => !prev)}
                  className="w-full p-3.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-sky-400 text-lg">menu_book</span>
                    <div>
                      <p className="font-bold text-xs sm:text-sm text-slate-100">
                        Hướng dẫn cấu hình IdP (Identity Provider)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Xem các bước tích hợp cho AWS IAM, Okta, Entra ID, Keycloak & Authentik
                      </p>
                    </div>
                  </div>
                  <span
                    className="material-symbols-outlined text-slate-400 transition-transform text-lg"
                    style={{ transform: showSamlGuide ? "rotate(180deg)" : "none" }}
                  >
                    expand_more
                  </span>
                </button>

                {showSamlGuide && (
                  <div className="p-4 border-t border-white/10 text-xs text-slate-200 flex flex-col gap-3">
                    <div className="p-3 rounded-lg border border-sky-400/30 bg-sky-400/10 text-sky-200 text-xs">
                      <p className="font-bold mb-1.5">🔑 Thông số Service Provider (SP) bắt buộc cấu hình tại IdP:</p>
                      <ul className="list-disc pl-4 space-y-1 font-mono text-[11px]">
                        <li>
                          <b>Assertion Consumer Service (ACS) URL:</b>{" "}
                          <code className="bg-black/30 px-1 py-0.5 rounded break-all">{samlAcsUrl}</code>
                        </li>
                        <li>
                          <b>SP Entity ID / Audience URI:</b>{" "}
                          <code className="bg-black/30 px-1 py-0.5 rounded break-all">
                            {samlForm.samlIssuer || "urn:9router:sp"}
                          </code>
                        </li>
                        <li>
                          <b>NameID Format:</b>{" "}
                          <code className="bg-black/30 px-1 py-0.5 rounded">EmailAddress</code> hoặc{" "}
                          <code className="bg-black/30 px-1 py-0.5 rounded">Unspecified</code>
                        </li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Import Card */}
              <div className="glass-well p-3.5 rounded-xl border border-dashed border-sky-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-xs sm:text-sm text-slate-100">Nhập nhanh siêu dữ liệu XML IdP</p>
                  <p className="text-xs text-slate-400">Tự động điền SSO URL, Issuer & Chứng chỉ từ file XML</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  icon="upload_file"
                  onClick={() => idpMetadataFileRef.current?.click()}
                >
                  Tải lên Metadata XML
                </Button>
                <input
                  ref={idpMetadataFileRef}
                  type="file"
                  accept=".xml,application/xml,text/xml"
                  className="hidden"
                  onChange={handleIdpMetadataUpload}
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Single Sign-On Service URL (samlEntryPoint)
                  </label>
                  <Input
                    placeholder="https://idp.example.com/app/saml/sso/..."
                    value={samlForm.samlEntryPoint}
                    onChange={(e) => updateSamlForm("samlEntryPoint", e.target.value)}
                    disabled={loading || samlLoading}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    SP Entity ID / Audience (samlIssuer)
                  </label>
                  <Input
                    placeholder="urn:9router:sp"
                    value={samlForm.samlIssuer}
                    onChange={(e) => updateSamlForm("samlIssuer", e.target.value)}
                    disabled={loading || samlLoading}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-300">
                      Chứng chỉ IdP X.509 (samlCert)
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon="file_upload"
                      onClick={() => certFileRef.current?.click()}
                    >
                      Tải file Cert
                    </Button>
                    <input
                      ref={certFileRef}
                      type="file"
                      accept=".crt,.pem,.cer,text/plain"
                      className="hidden"
                      onChange={handleCertFileUpload}
                    />
                  </div>
                  <textarea
                    rows={4}
                    placeholder="-----BEGIN CERTIFICATE-----&#10;MIIC...&#10;-----END CERTIFICATE-----"
                    value={samlForm.samlCert}
                    onChange={(e) => updateSamlForm("samlCert", e.target.value)}
                    className="glass-well w-full p-2.5 rounded-xl text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-400"
                    disabled={loading || samlLoading}
                  />
                  <p className="text-xs text-slate-400">Dán chứng chỉ Base64 hoặc khối PEM.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-slate-300">Nhãn nút đăng nhập</label>
                    <Input
                      placeholder="Sign in with SAML SSO"
                      value={samlForm.samlLoginLabel}
                      onChange={(e) => updateSamlForm("samlLoginLabel", e.target.value)}
                      disabled={loading || samlLoading}
                      className="text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-slate-300">Trường Email (Claim)</label>
                    <Input
                      placeholder="email"
                      value={samlForm.samlAttributeEmail}
                      onChange={(e) => updateSamlForm("samlAttributeEmail", e.target.value)}
                      disabled={loading || samlLoading}
                      className="font-mono text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-slate-300">Trường Tên hiển thị</label>
                    <Input
                      placeholder="name"
                      value={samlForm.samlAttributeName}
                      onChange={(e) => updateSamlForm("samlAttributeName", e.target.value)}
                      disabled={loading || samlLoading}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="glass-well flex flex-col gap-2.5 p-3.5 rounded-xl border border-white/10 text-xs text-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-100">ACS Callback URL</p>
                    <code className="block break-all font-mono text-[11px] text-slate-400">{samlAcsUrl}</code>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    icon="content_copy"
                    onClick={() => {
                      navigator.clipboard.writeText(samlAcsUrl);
                      setSamlStatus({ type: "success", message: "Đã sao chép ACS URL!" });
                    }}
                  >
                    Sao chép
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-100">SP XML Metadata</p>
                    <code className="block break-all font-mono text-[11px] text-slate-400">{samlMetadataUrl}</code>
                  </div>
                  <a
                    href={samlMetadataUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download="9router-sp-metadata.xml"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300 hover:underline shrink-0"
                  >
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    Tải XML
                  </a>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/10">
                <Button
                  type="button"
                  variant="primary"
                  loading={samlLoading}
                  onClick={() => saveSamlSettings(oidcForm.authMode)}
                  className="w-full sm:w-auto"
                >
                  Lưu cấu hình SAML
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={samlTestLoading}
                  onClick={testSamlConnection}
                  className="w-full sm:w-auto"
                >
                  Kiểm tra SAML
                </Button>
              </div>

              {samlTestStatus?.message && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    samlTestStatus.type === "error"
                      ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  }`}
                >
                  {samlTestStatus.message}
                </p>
              )}

              {samlStatus?.message && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    samlStatus.type === "error"
                      ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  }`}
                >
                  {samlStatus.message}
                </p>
              )}
            </div>
          ) : (
            /* OIDC Panel */
            <div className="flex flex-col gap-3.5 pt-2 border-t border-white/10">
              <div className="grid grid-cols-1 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">Issuer URL</label>
                  <Input
                    placeholder="https://auth.example.com/application/o/9router/"
                    value={oidcForm.oidcIssuerUrl}
                    onChange={(e) => updateOidcForm("oidcIssuerUrl", e.target.value)}
                    disabled={loading || oidcLoading}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">Client ID</label>
                  <Input
                    placeholder="9router-dashboard"
                    value={oidcForm.oidcClientId}
                    onChange={(e) => updateOidcForm("oidcClientId", e.target.value)}
                    disabled={loading || oidcLoading}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">Client Secret</label>
                  <Input
                    type="password"
                    placeholder="Để trống nếu muốn giữ Client Secret hiện tại"
                    value={oidcClientSecret}
                    onChange={(e) => setOidcClientSecret(e.target.value)}
                    disabled={loading || oidcLoading}
                    className="font-mono text-xs"
                  />
                  <p className="text-xs text-slate-400">Giá trị chỉ ghi một chiều sau khi lưu.</p>
                </div>
              </div>

              <div className="glass-well rounded-xl p-3 text-xs text-slate-400">
                <p className="font-semibold text-slate-200 mb-1">Redirect URI</p>
                <code className="block break-all font-mono text-sky-300">{oidcRedirectUri}</code>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/10">
                <Button
                  type="button"
                  variant="primary"
                  loading={oidcLoading}
                  onClick={() => saveOidcSettings()}
                  className="w-full sm:w-auto"
                >
                  Lưu cấu hình OIDC
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  loading={oidcTestLoading}
                  onClick={testOidcConnection}
                  className="w-full sm:w-auto"
                >
                  Kiểm tra kết nối OIDC
                </Button>
              </div>

              {oidcTestStatus?.message && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    oidcTestStatus.type === "error"
                      ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  }`}
                >
                  {oidcTestStatus.message}
                </p>
              )}

              {oidcStatus?.message && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    oidcStatus.type === "error"
                      ? "border-rose-400/30 bg-rose-500/10 text-rose-300"
                      : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                  }`}
                >
                  {oidcStatus.message}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
