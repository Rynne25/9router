"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Badge, Button, Input, Modal, Select } from "@/shared/components";

const VARIANT_CONFIG = {
  openai: {
    title: "Thêm OpenAI Compatible",
    type: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    namePlaceholder: "OpenAI Compatible (Prod)",
    prefixPlaceholder: "oc-prod",
    baseUrlHint: "Nhập Base URL (kết thúc bằng /v1) cho API tương thích OpenAI.",
    modelIdPlaceholder: "vd: gpt-4o, claude-3-5-sonnet",
    errorLabel: "OpenAI Compatible",
    hasApiType: true,
  },
  anthropic: {
    title: "Thêm Anthropic Compatible",
    type: "anthropic-compatible",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    namePlaceholder: "Anthropic Compatible (Prod)",
    prefixPlaceholder: "ac-prod",
    baseUrlHint: "Nhập Base URL (kết thúc bằng /v1) cho API tương thích Anthropic. Hệ thống sẽ tự nối /messages.",
    modelIdPlaceholder: "vd: claude-3-5-sonnet-20241022",
    errorLabel: "Anthropic Compatible",
    hasApiType: false,
  },
};

const API_TYPE_OPTIONS = [
  { value: "chat", label: "Chat Completions" },
  { value: "responses", label: "Responses API" },
];

function AddCompatibleModal({ variant, isOpen, onClose, onCreated }) {
  const config = VARIANT_CONFIG[variant];
  const initialFormData = () => ({
    name: "",
    prefix: "",
    ...(config.hasApiType ? { apiType: "chat" } : {}),
    baseUrl: config.defaultBaseUrl,
  });

  const [formData, setFormData] = useState(initialFormData);
  const [submitting, setSubmitting] = useState(false);
  const [checkKey, setCheckKey] = useState("");
  const [checkModelId, setCheckModelId] = useState("");
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        setValidationResult(null);
        setCheckKey("");
        setCheckModelId("");
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/provider-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          prefix: formData.prefix,
          ...(config.hasApiType ? { apiType: formData.apiType } : {}),
          baseUrl: formData.baseUrl,
          type: config.type,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onCreated(data.node);
        setFormData(initialFormData());
        setCheckKey("");
        setValidationResult(null);
      }
    } catch (error) {
      console.log(`Error creating ${config.errorLabel} node:`, error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/provider-nodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: formData.baseUrl,
          apiKey: checkKey,
          type: config.type,
          modelId: checkModelId.trim() || undefined,
        }),
      });
      const data = await res.json();
      setValidationResult(data);
    } catch {
      setValidationResult({ valid: false, error: "Lỗi kết nối mạng" });
    } finally {
      setValidating(false);
    }
  };

  const renderValidationResult = () => {
    if (!validationResult) return null;
    const { valid, error, method } = validationResult;
    if (valid) {
      return (
        <div className="flex items-center gap-2">
          <Badge variant="success">Hợp lệ</Badge>
          {method === "chat" && (
            <span className="text-xs text-text-muted">(qua kiểm tra inference)</span>
          )}
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="error">Không hợp lệ</Badge>
        {error && <span className="text-xs text-rose-400">{error}</span>}
      </div>
    );
  };

  return (
    <Modal isOpen={isOpen} title={config.title} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Input
          label="Tên hiển thị"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder={config.namePlaceholder}
          hint="Bắt buộc. Tên dễ nhớ cho node này."
        />
        <Input
          label="Prefix"
          value={formData.prefix}
          onChange={(e) => setFormData({ ...formData, prefix: e.target.value })}
          placeholder={config.prefixPlaceholder}
          hint="Bắt buộc. Dùng làm tiền tố định danh cho Model ID."
        />
        {config.hasApiType && (
          <Select
            label="Loại API"
            options={API_TYPE_OPTIONS}
            value={formData.apiType}
            onChange={(e) =>
              setFormData((prev) => ({
                ...prev,
                apiType: e.target.value,
                baseUrl: config.defaultBaseUrl,
              }))
            }
          />
        )}
        <Input
          label="Base URL"
          value={formData.baseUrl}
          onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
          placeholder={config.defaultBaseUrl}
          hint={config.baseUrlHint}
        />
        <div className="glass-well rounded-xl p-3.5 flex flex-col gap-3">
          <Input
            label="API Key (để kiểm tra)"
            type="password"
            value={checkKey}
            onChange={(e) => setCheckKey(e.target.value)}
          />
          <Input
            label="Model ID (tùy chọn)"
            value={checkModelId}
            onChange={(e) => setCheckModelId(e.target.value)}
            placeholder={config.modelIdPlaceholder}
            hint="Nếu nhà cung cấp không có endpoint /models, nhập Model ID để kiểm tra qua chat/completions."
          />
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Button
              onClick={handleValidate}
              disabled={!checkKey || validating || !formData.baseUrl.trim()}
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto"
            >
              {validating ? "Đang kiểm tra..." : "Kiểm tra"}
            </Button>
            {renderValidationResult()}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row pt-1">
          <Button
            onClick={handleSubmit}
            fullWidth
            disabled={
              !formData.name.trim() ||
              !formData.prefix.trim() ||
              !formData.baseUrl.trim() ||
              submitting
            }
          >
            {submitting ? "Đang tạo..." : "Tạo mới"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>
            Hủy
          </Button>
        </div>
      </div>
    </Modal>
  );
}

AddCompatibleModal.propTypes = {
  variant: PropTypes.oneOf(["openai", "anthropic"]).isRequired,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};

export default AddCompatibleModal;
