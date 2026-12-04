"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button, Badge, Input, Modal, Select } from "@/shared/components";
import { AI_PROVIDERS } from "@/shared/constants/providers";
import { planBulkAdd } from "@/shared/utils/bulkAdd";

const BULK_PLACEHOLDER = `name1|sk-key1\nname2|sk-key2\nsk-key-only-auto-named`;

export default function AddApiKeyModal({ isOpen, provider, providerName, isCompatible, isAnthropic, authType, authHint, website, proxyPools, error, existingNames, onSave, onBulkDone, onClose }) {
  const NONE_PROXY_POOL_VALUE = "__none__";
  const isOllamaLocal = provider === "ollama-local";
  const isAIStudio2Api = provider === "aistudio2api";
  const isCookie = authType === "cookie";
  const isXaiApiKey = provider === "xai" && !isCookie;
  const credentialLabel = isCookie
    ? "Giá trị Cookie"
    : provider === "qoder" || provider === "qoder-cn"
      ? "Personal Access Token (PAT)"
      : isAIStudio2Api
        ? "API Key (Tùy chọn)"
        : "API Key";
  const credentialPlaceholder = isCookie
    ? (provider === "grok-web" ? "sso=xxxxx... hoặc giá trị thô" : "eyJhbGciOi...")
    : (isXaiApiKey ? "xai-..." : provider === "qoder" || provider === "qoder-cn" ? "pt-..." : isAIStudio2Api ? "Bỏ trống nếu không đặt PROXY_API_KEY" : "");

  const isAzure = provider === "azure";
  const isCloudflareAi = provider === "cloudflare-ai";
  const usesAwsCredentialForm =
    AI_PROVIDERS?.[provider]?.credentialForm === "aws";
  const apiKeyOptionalWith = AI_PROVIDERS?.[provider]?.apiKeyOptionalWith || null;
  const providerRegions = AI_PROVIDERS?.[provider]?.regions || null;
  const defaultRegion = AI_PROVIDERS?.[provider]?.defaultRegion || providerRegions?.[0]?.id || "";

  const [formData, setFormData] = useState({
    name: "",
    apiKey: "",
    defaultModel: "",
    priority: 1,
    proxyPoolId: NONE_PROXY_POOL_VALUE,
    ollamaHostUrl: "",
    aistudioHostUrl: "http://127.0.0.1:2048",
    aistudioAccount: "",
  });
  const [azureData, setAzureData] = useState({
    azureEndpoint: "",
    apiVersion: "2024-10-01-preview",
    deployment: "",
    organization: "",
  });
  const [cloudflareData, setCloudflareData] = useState({ accountId: "" });
  const [bedrockData, setBedrockData] = useState({
    profile: "",
    region: "",
    accessKeyId: "",
    sessionToken: "",
  });
  const [region, setRegion] = useState(defaultRegion);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [cliDetecting, setCliDetecting] = useState(false);
  const [cliDetectError, setCliDetectError] = useState(null);

  const handleCommandCodeAutoImport = async () => {
    setCliDetecting(true);
    setCliDetectError(null);
    try {
      const res = await fetch("/api/oauth/commandcode/auto-import");
      const data = await res.json();
      if (data.found && data.apiKey) {
        setFormData((prev) => ({
          ...prev,
          name: prev.name || data.userName || data.keyName || "CommandCode CLI",
          apiKey: data.apiKey,
        }));
      } else {
        setCliDetectError(data.error || "Không tìm thấy thông tin đăng nhập Command Code");
      }
    } catch {
      setCliDetectError("Lỗi tự động nhập từ Command Code CLI");
    } finally {
      setCliDetecting(false);
    }
  };
  const bulkPlaceholder = isCloudflareAi
    ? `name1|sk-key1|acc123456\nname2|sk-key2|def789012\nsk-key-only-auto-named`
    : provider === "qoder" || provider === "qoder-cn"
      ? `name1|pt-xxxxx\nname2|pt-yyyyy\npt-only-auto-named`
      : BULK_PLACEHOLDER;

  const [mode, setMode] = useState("single");
  const [bulkText, setBulkText] = useState("");
  const [bulkResult, setBulkResult] = useState(null);

  const buildProviderSpecificData = () => {
    if (isAIStudio2Api) {
      const data = {
        baseUrl: formData.aistudioHostUrl.trim() || "http://127.0.0.1:2048",
      };
      if (formData.aistudioAccount.trim()) {
        data.aistudioAccount = formData.aistudioAccount.trim();
      }
      return data;
    }
    if (isOllamaLocal && formData.ollamaHostUrl.trim()) {
      return { baseUrl: formData.ollamaHostUrl.trim() };
    }
    if (isAzure) {
      return {
        azureEndpoint: azureData.azureEndpoint,
        apiVersion: azureData.apiVersion,
        deployment: azureData.deployment,
        organization: azureData.organization,
      };
    }
    if (isCloudflareAi) {
      return { accountId: cloudflareData.accountId };
    }
    if (usesAwsCredentialForm) {
      const data = {};
      if (bedrockData.profile.trim()) data.profile = bedrockData.profile.trim();
      if (bedrockData.region.trim()) data.region = bedrockData.region.trim();
      if (bedrockData.accessKeyId.trim()) data.accessKeyId = bedrockData.accessKeyId.trim();
      if (bedrockData.sessionToken.trim()) data.sessionToken = bedrockData.sessionToken.trim();
      return Object.keys(data).length ? data : undefined;
    }
    if (providerRegions && region) {
      return { region };
    }
    return undefined;
  };

  const apiKeySatisfied = () => {
    const psd = buildProviderSpecificData();
    if (apiKeyOptionalWith && psd?.[apiKeyOptionalWith]) return true;
    if (usesAwsCredentialForm) return !!formData.apiKey && !!psd?.accessKeyId;
    return !!formData.apiKey;
  };

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: formData.apiKey, providerSpecificData: buildProviderSpecificData() }),
      });
      const data = await res.json();
      setValidationResult(data.valid ? "success" : "failed");
    } catch {
      setValidationResult("failed");
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async () => {
    if (!provider) return;
    if (!isOllamaLocal && !isAIStudio2Api && !apiKeySatisfied()) return;
    if (!isOllamaLocal && !isAIStudio2Api) {
      if (!formData.name) return;
    }
    if (isCompatible && !formData.defaultModel.trim()) return;

    setSaving(true);
    try {
      let isValid = false;
      try {
        setValidating(true);
        setValidationResult(null);
        const res = await fetch("/api/providers/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, apiKey: formData.apiKey, providerSpecificData: buildProviderSpecificData() }),
        });
        const data = await res.json();
        isValid = !!data.valid;
        setValidationResult(isValid ? "success" : "failed");
      } catch {
        setValidationResult("failed");
      } finally {
        setValidating(false);
      }

      await onSave({
        name: formData.name || (isOllamaLocal ? "Ollama Local" : isAIStudio2Api ? "AIStudio2API Local" : ""),
        apiKey: formData.apiKey,
        defaultModel: isCompatible ? formData.defaultModel.trim() : undefined,
        priority: formData.priority,
        proxyPoolId: formData.proxyPoolId === NONE_PROXY_POOL_VALUE ? null : formData.proxyPoolId,
        testStatus: isValid ? "active" : "unknown",
        providerSpecificData: buildProviderSpecificData()
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBulkSubmit = async () => {
    const lines = bulkText.split("\n");
    if (!lines.length) return;
    const plan = planBulkAdd(lines, existingNames, { isCloudflareAi });
    if (!plan.length) return;
    setSaving(true);
    setBulkResult(null);
    let success = 0;
    let failed = 0;
    for (const entry of plan) {
      try {
        let isValid = false;
        try {
          const vres = await fetch("/api/providers/validate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ provider, apiKey: entry.apiKey }),
          });
          const vdata = await vres.json().catch(() => ({}));
          isValid = !!vdata.valid;
        } catch {
          isValid = false;
        }
        const res = await fetch("/api/providers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            apiKey: entry.apiKey,
            name: entry.name,
            priority: 1,
            testStatus: isValid ? "active" : "unknown",
            ...(entry.providerSpecificData ? { providerSpecificData: entry.providerSpecificData } : {}),
          }),
        });
        if (res.ok) success++;
        else failed++;
      } catch {
        failed++;
      }
    }
    setSaving(false);
    setBulkResult({ success, failed });
    if (success > 0 && onBulkDone) onBulkDone();
  };

  if (!provider) return null;

  return (
    <Modal isOpen={isOpen} title={`Thêm ${providerName || provider} ${credentialLabel}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {!usesAwsCredentialForm && (
          <div className="glass-well flex gap-1 rounded-xl p-1">
            <Button size="sm" variant={mode === "single" ? "primary" : "ghost"} onClick={() => { setMode("single"); setBulkResult(null); }} className="flex-1">Từng kết nối</Button>
            <Button size="sm" variant={mode === "bulk" ? "primary" : "ghost"} onClick={() => { setMode("bulk"); setBulkResult(null); }} className="flex-1">Thêm hàng loạt</Button>
          </div>
        )}

        {mode === "bulk" && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-text-muted">
              {isCloudflareAi
                ? <>Một key trên một dòng. Cú pháp: <code>name|apiKey|accountId</code> hoặc chỉ <code>apiKey</code> (tự đặt tên theo chỉ mục).</>
                : provider === "qoder" || provider === "qoder-cn"
                  ? <>Một PAT trên một dòng. Cú pháp: <code>name|pt-...</code> hoặc chỉ <code>pt-...</code> (tự đặt tên theo chỉ mục).</>
                  : <>Một key trên một dòng. Cú pháp: <code>name|apiKey</code> hoặc chỉ <code>apiKey</code> (tự đặt tên theo chỉ mục).</>
              }
            </p>
            <textarea
              className="glass-well w-full rounded-xl p-3 text-xs font-mono resize-y min-h-[140px] focus:outline-none focus:border-sky-400/50"
              placeholder={bulkPlaceholder}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            {bulkResult && (
              <div className={`text-xs font-semibold ${bulkResult.failed > 0 ? "text-amber-300" : "text-emerald-300"}`}>
                ✓ Đã thêm {bulkResult.success}{bulkResult.failed > 0 ? `, ✗ ${bulkResult.failed} thất bại` : ""}
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={handleBulkSubmit} fullWidth disabled={saving || !bulkText.trim()}>
                {saving ? "Đang thêm..." : "Thêm tất cả key"}
              </Button>
              <Button onClick={onClose} variant="ghost" fullWidth>Hủy</Button>
            </div>
          </div>
        )}

        {mode === "single" && (<>
        <Input
          label="Tên kết nối"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={isOllamaLocal ? "Ollama Local" : isAIStudio2Api ? "AIStudio2API Local" : "Production Key"}
        />
        {isAIStudio2Api && (
          <div className="flex flex-col gap-3 rounded-xl border border-sky-400/20 bg-sky-400/[0.04] p-3">
            <div className="flex gap-2">
              <Input
                label="AIStudio2API Base URL"
                value={formData.aistudioHostUrl}
                onChange={(e) => setFormData({ ...formData, aistudioHostUrl: e.target.value })}
                placeholder="http://127.0.0.1:2048"
                hint="URL gốc của dịch vụ AIStudio2API (mặc định: http://127.0.0.1:2048)"
                className="flex-1"
              />
              <div className="pt-6">
                <Button onClick={handleValidate} disabled={validating || saving} variant="secondary">
                  {validating ? "Đang kiểm..." : "Kiểm tra"}
                </Button>
              </div>
            </div>
            <Input
              label="Tài khoản Google ghim (Tùy chọn)"
              value={formData.aistudioAccount}
              onChange={(e) => setFormData({ ...formData, aistudioAccount: e.target.value })}
              placeholder="vidu@gmail.com (hoặc bỏ trống)"
              hint="Gửi header X-AIStudio-Account để chỉ định 1 tài khoản cụ thể. Bỏ trống để dùng pool tự động."
            />
          </div>
        )}
        {isOllamaLocal && (
          <div className="flex gap-2">
            <Input
              label="Ollama Host URL"
              value={formData.ollamaHostUrl}
              onChange={(e) => setFormData({ ...formData, ollamaHostUrl: e.target.value })}
              placeholder="http://localhost:11434"
              className="flex-1"
            />
            <div className="pt-6">
              <Button onClick={handleValidate} disabled={validating || saving} variant="secondary">
                {validating ? "Đang kiểm..." : "Kiểm tra"}
              </Button>
            </div>
          </div>
        )}
        {provider === "commandcode" && (
          <div className="glass-well flex items-center justify-between p-3.5 rounded-xl border border-white/10">
            <div>
              <div className="text-xs font-semibold text-text-main">Phát hiện Command Code CLI?</div>
              <div className="text-xs text-text-muted">Nhập API key trực tiếp từ ~/.commandcode/auth.json</div>
              {cliDetectError && <div className="text-xs text-rose-400 mt-1">{cliDetectError}</div>}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleCommandCodeAutoImport}
              disabled={cliDetecting || saving}
            >
              {cliDetecting ? "Đang nhập..." : "Nhập từ CLI"}
            </Button>
          </div>
        )}
        {!isOllamaLocal && (
          <div className="flex gap-2">
            <Input
              label={credentialLabel}
              type={isCookie ? "text" : "password"}
              value={formData.apiKey}
              onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
              placeholder={credentialPlaceholder}
              className="flex-1"
            />
            <div className="pt-6">
              <Button onClick={handleValidate} disabled={!apiKeySatisfied() || validating || saving} variant="secondary">
                {validating ? "Đang kiểm..." : "Kiểm tra"}
              </Button>
            </div>
          </div>
        )}
        {isXaiApiKey && (
          <p className="text-xs text-text-muted">
            Sử dụng API key trực tiếp từ console.x.ai. Khác với kết nối OAuth Grok Build.
          </p>
        )}
        {isCookie && authHint && (
          <p className="text-xs text-text-muted">
            {authHint}
            {website && (
              <>
                {" "}
                <a href={website} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">
                  Mở {website.replace(/^https?:\/\//, "")}
                </a>
              </>
            )}
          </p>
        )}
        {providerRegions && (
          <Select
            label="Khu vực (Region)"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            options={providerRegions.map((r) => ({ value: r.id, label: r.label }))}
          />
        )}
        {isCompatible && (
          <Input
            label="Model mặc định"
            value={formData.defaultModel}
            onChange={(e) => setFormData({ ...formData, defaultModel: e.target.value })}
            placeholder={isAnthropic ? "claude-3-5-sonnet-latest" : "gpt-4o-mini"}
          />
        )}
        {isOllamaLocal && (
          <p className="text-xs text-text-muted">
            Để trống để dùng <code>http://localhost:11434</code>. Với Ollama từ xa, nhập URL đầy đủ (vd: <code>http://192.168.1.10:11434</code>).
          </p>
        )}
        {validationResult && (
          <Badge variant={validationResult === "success" ? "success" : "error"}>
            {validationResult === "success" ? "Hợp lệ" : "Không hợp lệ"}
          </Badge>
        )}
        {error && (
          <p className="text-xs text-rose-400 break-words">{error}</p>
        )}
        {isCompatible && (
          <p className="text-xs text-text-muted">
            Nhập chính xác Model ID mà endpoint tương thích hỗ trợ. Model này sẽ được lưu làm mặc định cho kết nối.
          </p>
        )}
        {isCloudflareAi && (
          <div className="glass-well p-4 rounded-xl space-y-2">
            <h3 className="font-semibold text-xs text-text-main">Cloudflare Workers AI</h3>
            <Input
              label="Account ID"
              value={cloudflareData.accountId}
              onChange={(e) => setCloudflareData({ ...cloudflareData, accountId: e.target.value })}
              placeholder="abc123def456..."
            />
            <p className="text-xs text-text-muted">
              Lấy Account ID ở cột bên phải trang tổng quan <a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">dash.cloudflare.com</a>
            </p>
          </div>
        )}
        {usesAwsCredentialForm && (
          <div className="glass-well p-4 rounded-xl space-y-3">
            <h3 className="font-semibold text-xs text-text-main">AWS Bedrock Credentials</h3>
            <div className="flex flex-col gap-2.5">
              <Input
                label="AWS Profile (SSO — khuyến nghị)"
                value={bedrockData.profile}
                onChange={(e) => setBedrockData({ ...bedrockData, profile: e.target.value })}
                placeholder="my-sso-profile"
              />
              <Input
                label="Region"
                value={bedrockData.region}
                onChange={(e) => setBedrockData({ ...bedrockData, region: e.target.value })}
                placeholder="us-east-1"
              />
            </div>
            <p className="text-xs text-text-muted">
              Cấu hình profile trong <code>~/.aws/config</code> và để trống API key, sau đó chạy
              {" "}<code>aws sso login --profile {bedrockData.profile || "my-sso-profile"}</code>.
            </p>
            <div className="flex flex-col gap-2.5 mt-2">
              <Input
                label="Access Key ID (chỉ dành cho static key)"
                value={bedrockData.accessKeyId}
                onChange={(e) => setBedrockData({ ...bedrockData, accessKeyId: e.target.value })}
                placeholder="AKIA..."
              />
              <Input
                label="Session Token (chỉ cho token tạm ASIA...)"
                type="password"
                value={bedrockData.sessionToken}
                onChange={(e) => setBedrockData({ ...bedrockData, sessionToken: e.target.value })}
                placeholder="FwoGZXIvYXdz..."
              />
            </div>
          </div>
        )}
        {isAzure && (
          <div className="glass-well p-4 rounded-xl space-y-2.5">
            <h3 className="font-semibold text-xs text-text-main">Cấu hình Azure OpenAI</h3>
            <Input
              label="Azure Endpoint"
              value={azureData.azureEndpoint}
              onChange={(e) => setAzureData({ ...azureData, azureEndpoint: e.target.value })}
              placeholder="https://your-resource.openai.azure.com"
            />
            <Input
              label="Deployment Name"
              value={azureData.deployment}
              onChange={(e) => setAzureData({ ...azureData, deployment: e.target.value })}
              placeholder="gpt-4"
            />
            <Input
              label="API Version"
              value={azureData.apiVersion}
              onChange={(e) => setAzureData({ ...azureData, apiVersion: e.target.value })}
              placeholder="2024-10-01-preview"
            />
            <Input
              label="Organization"
              value={azureData.organization}
              onChange={(e) => setAzureData({ ...azureData, organization: e.target.value })}
              placeholder="Organization ID"
            />
          </div>
        )}

        <Input
          label="Độ ưu tiên"
          type="number"
          value={formData.priority}
          onChange={(e) => setFormData({ ...formData, priority: Number.parseInt(e.target.value) || 1 })}
        />

        <Select
          label="Proxy Pool"
          value={formData.proxyPoolId}
          onChange={(e) => setFormData({ ...formData, proxyPoolId: e.target.value })}
          options={[
            { value: NONE_PROXY_POOL_VALUE, label: "Không dùng Proxy" },
            ...(proxyPools || []).map((pool) => ({ value: pool.id, label: pool.name })),
          ]}
          placeholder="Không dùng Proxy"
        />

        <div className="flex gap-2 pt-1">
          <Button onClick={handleSubmit} fullWidth disabled={saving || (!isOllamaLocal && (!formData.name || !apiKeySatisfied())) || (isCompatible && !formData.defaultModel.trim()) || (isAzure && (!azureData.azureEndpoint || !azureData.deployment || !azureData.organization)) || (isCloudflareAi && !cloudflareData.accountId)}>
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>
            Hủy
          </Button>
        </div>
        </>)}
      </div>
    </Modal>
  );
}

AddApiKeyModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  provider: PropTypes.string,
  providerName: PropTypes.string,
  isCompatible: PropTypes.bool,
  isAnthropic: PropTypes.bool,
  authType: PropTypes.string,
  authHint: PropTypes.string,
  website: PropTypes.string,
  proxyPools: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
  })),
  error: PropTypes.string,
  existingNames: PropTypes.arrayOf(PropTypes.string),
  onSave: PropTypes.func.isRequired,
  onBulkDone: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
