"use client";

import { Button, Input, Modal, Toggle } from "@/shared/components";

export default function ProxyPoolFormModal({
  isOpen = false,
  isEdit = false,
  formData = {},
  onChange,
  onSave,
  onClose,
  saving = false,
}) {
  return (
    <Modal
      isOpen={isOpen}
      title={isEdit ? "Sửa Proxy Pool" : "Thêm Proxy Pool"}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <Input
          label="Tên hiển thị"
          value={formData.name || ""}
          onChange={(e) => onChange?.("name", e.target.value)}
          placeholder="Proxy Văn Phòng"
        />
        <Input
          label="Địa chỉ Proxy URL"
          value={formData.proxyUrl || ""}
          onChange={(e) => onChange?.("proxyUrl", e.target.value)}
          placeholder="http://127.0.0.1:7897"
        />
        <Input
          label="Bỏ qua Proxy (No Proxy)"
          value={formData.noProxy || ""}
          onChange={(e) => onChange?.("noProxy", e.target.value)}
          placeholder="localhost,127.0.0.1,.internal"
          hint="Danh sách host/domain phân cách bằng dấu phẩy không đi qua proxy"
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Giới hạn dung lượng (MB)"
            type="number"
            min="0"
            step="0.1"
            value={formData.quotaLimitMb ?? ""}
            onChange={(e) => onChange?.("quotaLimitMb", e.target.value)}
            placeholder="VD: 100 (trống = Không giới hạn)"
          />
          {isEdit && (
            <Input
              label="Đã dùng hiện tại (MB)"
              type="number"
              min="0"
              step="0.01"
              value={formData.usedMb ?? "0"}
              onChange={(e) => onChange?.("usedMb", e.target.value)}
              placeholder="0"
            />
          )}
        </div>

        <div className="glass-well flex flex-col gap-3 rounded-xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-text-main">Kích hoạt</p>
            <p className="text-[11px] text-text-muted">
              Proxy đã tắt sẽ bị bỏ qua trong quá trình phân giải yêu cầu.
            </p>
          </div>
          <Toggle
            checked={formData.isActive === true}
            onChange={() => onChange?.("isActive", !formData.isActive)}
            disabled={saving}
          />
        </div>

        <div className="glass-well flex flex-col gap-3 rounded-xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-text-main">Chế độ Strict Proxy</p>
            <p className="text-[11px] text-text-muted">
              Báo lỗi ngay nếu proxy không kết nối được thay vì tự chuyển sang kết nối trực tiếp.
            </p>
          </div>
          <Toggle
            checked={formData.strictProxy === true}
            onChange={() => onChange?.("strictProxy", !formData.strictProxy)}
            disabled={saving}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-1">
          <Button
            fullWidth
            onClick={onSave}
            disabled={!formData.name?.trim() || !formData.proxyUrl?.trim() || saving}
          >
            {saving ? "Đang lưu..." : "Lưu"}
          </Button>
          <Button fullWidth variant="ghost" onClick={onClose} disabled={saving}>
            Hủy
          </Button>
        </div>
      </div>
    </Modal>
  );
}
