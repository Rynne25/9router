"use client";

import { Suspense } from "react";
import FleetDeck from "./FleetDeck";

export default function QuotaPage() {
  return (
    <div className="w-full">
      <Suspense fallback={<div className="h-[calc(100dvh-9rem)] min-h-[560px] rounded-lg border border-white/[0.07] bg-[#0A0B0E] animate-pulse" />}>
        <FleetDeck />
      </Suspense>
    </div>
  );
}
