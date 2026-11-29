"use client";

import { Suspense } from "react";
import FleetDeck from "./FleetDeck";

export default function QuotaPage() {
  return (
    <div className="w-full">
      <Suspense fallback={<div className="glass-panel h-[calc(100dvh-8.5rem)] min-h-[560px] rounded-2xl animate-pulse" />}>
        <FleetDeck />
      </Suspense>
    </div>
  );
}
