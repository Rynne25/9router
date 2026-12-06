"use client";

import { cn } from "@/shared/utils/cn";

export function Spinner({ size = "md", className }) {
  const sizes = {
    sm: "size-4 text-[16px]",
    md: "size-6 text-[24px]",
    lg: "size-8 text-[32px]",
    xl: "size-12 text-[48px]",
  };

  return (
    <span
      className={cn(
        "material-symbols-outlined animate-spin text-[#85a6ff]",
        sizes[size] || sizes.md,
        className
      )}
    >
      progress_activity
    </span>
  );
}

export function PageLoading({ message = "Đang tải..." }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center smoked-aurora-canvas">
      <Spinner size="xl" />
      <p className="mt-4 text-sm text-text-muted">{message}</p>
    </div>
  );
}

export function Skeleton({ className, ...props }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-white/[0.06]",
        className
      )}
      {...props}
    />
  );
}

export function CardSkeleton() {
  return (
    <div className="p-5 rounded-2xl glass-surface">
      <div className="flex items-center justify-between mb-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="size-9 rounded-xl" />
      </div>
      <Skeleton className="h-7 w-20 mb-2" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

export default function Loading({ type = "spinner", ...props }) {
  switch (type) {
    case "page":
      return <PageLoading {...props} />;
    case "skeleton":
      return <Skeleton {...props} />;
    case "card":
      return <CardSkeleton {...props} />;
    default:
      return <Spinner {...props} />;
  }
}
