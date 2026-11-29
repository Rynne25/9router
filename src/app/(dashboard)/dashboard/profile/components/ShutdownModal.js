import { useState } from "react";
import { ConfirmModal } from "@/shared/components/Modal";

export default function ShutdownModal({ isOpen, onClose }) {
  const [isShuttingDown, setIsShuttingDown] = useState(false);

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try {
      await fetch("/api/version/shutdown", { method: "POST" });
    } catch {
      // Expected to fail as server shuts down; ignore error
    }
    setIsShuttingDown(false);
    onClose?.();
  };

  return (
    <ConfirmModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={handleShutdown}
      title="Tắt máy chủ Proxy"
      message="Bạn có chắc chắn muốn dừng máy chủ 9Router Proxy ngay bây giờ không?"
      confirmText="Tắt máy chủ"
      cancelText="Hủy"
      variant="danger"
      loading={isShuttingDown}
    />
  );
}
