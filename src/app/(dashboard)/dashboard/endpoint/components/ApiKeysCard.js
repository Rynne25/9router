"use client";

import PropTypes from "prop-types";
import { Button, Input, Modal, Toggle } from "@/shared/components";
import SecurityWarning from "./SecurityWarning";
import KeyAccessControls from "./KeyAccessControls";

export default function ApiKeysCard({
  keys,
  visibleKeys,
  maskKey,
  toggleKeyVisibility,
  copy,
  copied,
  requireApiKey,
  onToggleRequireApiKey,
  isRemoteHost,
  showAddModal,
  setShowAddModal,
  newKeyName,
  setNewKeyName,
  handleCreateKey,
  createdKey,
  setCreatedKey,
  handleDeleteKey,
  handleToggleKey,
  handleUpdateKeyAccess,
  onRequestConfirm,
}) {
  return (
    <>
      <section id="require-api-key" className="glass-panel rounded-2xl p-4 sm:p-5 border border-white/10 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-text-main flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-400 text-[18px]">
              vpn_key
            </span>
            <span>Danh sách Khóa API</span>
          </h2>
          <Button icon="add" onClick={() => setShowAddModal(true)} size="sm" variant="primary">
            Tạo khóa mới
          </Button>
        </div>

        <div className="glass-well rounded-xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-xs sm:text-sm text-text-main">Bắt buộc xác thực API Key</p>
            <p className="text-xs text-text-muted mt-0.5">
              Từ chối mọi yêu cầu /v1 không mang theo khóa API hợp lệ
            </p>
          </div>
          <Toggle
            checked={requireApiKey}
            onChange={() => onToggleRequireApiKey(!requireApiKey)}
            ariaLabel="Bắt buộc xác thực API Key"
          />
        </div>

        {isRemoteHost && !requireApiKey && (
          <div className="-mt-1">
            <SecurityWarning message="Cảnh báo: Điểm gọi API đang mở tự do trên mạng mà không cần API key." />
          </div>
        )}

        {keys.length === 0 ? (
          <div className="text-center py-10 glass-well rounded-xl border border-dashed border-white/10">
            <div className="inline-flex items-center justify-center size-12 rounded-2xl bg-indigo-500/15 text-indigo-300 mb-3 border border-indigo-400/30">
              <span className="material-symbols-outlined text-[24px]">
                vpn_key
              </span>
            </div>
            <p className="text-text-main font-semibold text-sm mb-1">Chưa có khóa API nào</p>
            <p className="text-xs text-text-muted mb-3">
              Tạo khóa API đầu tiên để bảo vệ endpoint /v1 của bạn
            </p>
            <Button icon="add" size="sm" variant="primary" onClick={() => setShowAddModal(true)}>
              Tạo khóa mới
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {keys.map((key) => (
              <div
                key={key.id}
                className={`group glass-well rounded-xl p-3.5 flex items-start justify-between gap-3 transition-all ${
                  key.isActive === false ? "opacity-60" : "hover:border-sky-400/30"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-text-main">{key.name}</p>
                    {key.isActive === false && (
                      <span className="text-[10px] font-mono px-2 py-0.2 rounded-full border border-amber-400/40 bg-amber-500/15 text-amber-300 font-bold">
                        Đang tạm dừng
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-1.5 min-w-0 flex-wrap">
                    <code className="text-xs text-sky-300 font-mono break-all min-w-0 bg-black/40 px-2 py-0.5 rounded border border-white/10">
                      {visibleKeys.has(key.id) ? key.key : maskKey(key.key)}
                    </code>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleKeyVisibility(key.id)}
                        className="p-1 hover:bg-white/[0.06] rounded text-text-muted hover:text-sky-300 transition-all cursor-pointer"
                        title={
                          visibleKeys.has(key.id) ? "Ẩn khóa" : "Hiện khóa"
                        }
                        aria-label={
                          visibleKeys.has(key.id)
                            ? `Ẩn khóa ${key.name}`
                            : `Hiện khóa ${key.name}`
                        }
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {visibleKeys.has(key.id)
                            ? "visibility_off"
                            : "visibility"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copy(key.key, key.id)}
                        className="p-1 hover:bg-white/[0.06] rounded text-text-muted hover:text-sky-300 transition-all cursor-pointer"
                        title="Chép khóa"
                        aria-label={`Sao chép khóa ${key.name}`}
                      >
                        <span className="material-symbols-outlined text-[15px]">
                          {copied === key.id ? "check" : "content_copy"}
                        </span>
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] font-mono text-text-muted mt-1.5">
                    Tạo ngày {new Date(key.createdAt).toLocaleDateString()}
                  </p>

                  <KeyAccessControls
                    apiKey={key}
                    onChange={(access) => handleUpdateKeyAccess(key.id, access)}
                    onRequestRestrict={() =>
                      onRequestConfirm({
                        title: "Giới hạn quyền khóa API",
                        message: `Giới hạn quyền khóa API "${key.name}"?\n\nKhóa sẽ chỉ được phép gọi các combo và model được chỉ định. Cho đến khi bạn thêm model, khóa sẽ không thể gọi API.`,
                        onConfirm: async () => {
                          onRequestConfirm(null);
                          handleUpdateKeyAccess(key.id, {
                            restricted: true,
                            allow: key.access?.allow || [],
                          });
                        },
                      })
                    }
                  />
                </div>

                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <Toggle
                    size="sm"
                    checked={key.isActive ?? true}
                    onChange={(checked) => {
                      if (key.isActive && !checked) {
                        onRequestConfirm({
                          title: "Tạm dừng khóa API",
                          message: `Tạm dừng khóa API "${key.name}"?\n\nKhóa này sẽ ngừng hoạt động ngay lập tức nhưng có thể bật lại bất kỳ lúc nào.`,
                          onConfirm: async () => {
                            onRequestConfirm(null);
                            handleToggleKey(key.id, checked);
                          },
                        });
                      } else {
                        handleToggleKey(key.id, checked);
                      }
                    }}
                    title={key.isActive ? "Tạm dừng khóa" : "Kích hoạt lại khóa"}
                    ariaLabel={key.isActive ? `Tạm dừng khóa ${key.name}` : `Kích hoạt khóa ${key.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => handleDeleteKey(key.id)}
                    className="p-2 hover:bg-rose-500/15 rounded-lg text-rose-400 transition-all cursor-pointer"
                    title="Xóa khóa API"
                    aria-label={`Xóa khóa ${key.name}`}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      delete
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Key Modal */}
      <Modal
        isOpen={showAddModal}
        title="Tạo khóa API mới"
        onClose={() => {
          setShowAddModal(false);
          setNewKeyName("");
        }}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <Input
            label="Tên khóa API"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Ví dụ: Cursor Production Key"
          />
          <div className="flex gap-2">
            <Button
              onClick={handleCreateKey}
              fullWidth
              disabled={!newKeyName.trim()}
              variant="primary"
            >
              Tạo khóa
            </Button>
            <Button
              onClick={() => {
                setShowAddModal(false);
                setNewKeyName("");
              }}
              variant="ghost"
              fullWidth
            >
              Hủy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Created Key Modal */}
      <Modal
        isOpen={!!createdKey}
        title="Đã tạo Khóa API thành công"
        onClose={() => setCreatedKey(null)}
      >
        <div className="flex flex-col gap-4 text-text-main">
          <div className="bg-amber-500/12 border border-amber-400/30 rounded-xl p-4">
            <p className="text-xs sm:text-sm text-amber-200 mb-1 font-semibold">
              Lưu khóa này ngay bây giờ!
            </p>
            <p className="text-xs text-text-muted">
              Lưu trữ khóa này ở nơi an toàn. Bạn có thể xem hoặc sao chép lại sau trong danh sách Khóa API.
            </p>
          </div>
          <div className="flex gap-2">
            <Input
              value={createdKey || ""}
              readOnly
              className="flex-1 font-mono text-xs bg-black/40"
            />
            <Button
              variant="secondary"
              icon={copied === "created_key" ? "check" : "content_copy"}
              onClick={() => copy(createdKey, "created_key")}
            >
              {copied === "created_key" ? "Đã chép" : "Chép"}
            </Button>
          </div>
          <Button onClick={() => setCreatedKey(null)} fullWidth variant="primary">
            Hoàn tất
          </Button>
        </div>
      </Modal>
    </>
  );
}

ApiKeysCard.propTypes = {
  keys: PropTypes.arrayOf(PropTypes.object).isRequired,
  visibleKeys: PropTypes.object.isRequired,
  maskKey: PropTypes.func.isRequired,
  toggleKeyVisibility: PropTypes.func.isRequired,
  copy: PropTypes.func.isRequired,
  copied: PropTypes.string,
  requireApiKey: PropTypes.bool.isRequired,
  onToggleRequireApiKey: PropTypes.func.isRequired,
  isRemoteHost: PropTypes.bool.isRequired,
  showAddModal: PropTypes.bool.isRequired,
  setShowAddModal: PropTypes.func.isRequired,
  newKeyName: PropTypes.string.isRequired,
  setNewKeyName: PropTypes.func.isRequired,
  handleCreateKey: PropTypes.func.isRequired,
  createdKey: PropTypes.string,
  setCreatedKey: PropTypes.func.isRequired,
  handleDeleteKey: PropTypes.func.isRequired,
  handleToggleKey: PropTypes.func.isRequired,
  handleUpdateKeyAccess: PropTypes.func.isRequired,
  onRequestConfirm: PropTypes.func.isRequired,
};
