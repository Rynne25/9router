"use client";

import { useEffect, useId, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function stepSpring(pos, vel, target, stiffness, damping, dt) {
  const force = (target - pos) * stiffness;
  const nextVel = (vel + force * dt) * Math.exp(-damping * dt);
  const nextPos = pos + nextVel * dt;
  return [nextPos, nextVel];
}

function selectSpringParams(travelDistance) {
  if (travelDistance <= 64) {
    // Adjacent item (~320ms): taut liquid glide with soft meniscus pull
    return {
      leadStiffness: 300,
      leadDamping: 23.5,
      tailStiffness: 175,
      tailDamping: 19.5,
      beadStiffness: 120,
      beadDamping: 16.5,
    };
  }
  if (travelDistance <= 185) {
    // Medium jump (~380ms): visible stretch & droplet tail
    return {
      leadStiffness: 235,
      leadDamping: 20.5,
      tailStiffness: 128,
      tailDamping: 17.5,
      beadStiffness: 88,
      beadDamping: 15,
    };
  }
  // Long jump across sections (~440-480ms): distinct droplet pinch-off & coalesce
  return {
    leadStiffness: 190,
    leadDamping: 18.5,
    tailStiffness: 96,
    tailDamping: 15.8,
    beadStiffness: 66,
    beadDamping: 14,
  };
}

/**
 * Zero-layout GPU-composited dual-layer liquid droplet active pill for Sidebar navigation:
 * - Never writes style.width / style.height inside requestAnimationFrame ticks (zero layout thrash).
 * - Dynamically activates SVG Gooey Metaball filter ONLY while the droplet is in flight (0ms idle SVG cost).
 * - Uses transform: translate3d(...) scale(...) + opacity exclusively on compositor layers.
 */
export default function SidebarLiquidPill({
  navRef,
  itemRefs,
  activeHref,
  isCompact,
  isMobileDrawer,
  onReady,
}) {
  const uid = useId().replace(/:/g, "");
  const gooFilterId = `sidebar-liquid-goo-${uid}`;

  const layerRootRef = useRef(null);
  const gooBoundsRef = useRef(null);
  const shellRef = useRef(null);
  const glintRef = useRef(null);
  const leadBlobRef = useRef(null);
  const tailBlobRef = useRef(null);
  const beadBlobRef = useRef(null);

  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  const animRef = useRef({
    rafId: null,
    initialized: false,
    visible: false,
    gooActive: false,
    lastTs: 0,
    travelDist: 0,
    params: selectSpringParams(40),
    // Committed DOM base dimensions (only updated when target size changes, never per frame)
    baseW: 0,
    baseH: 0,
    coreW: 0,
    coreH: 0,
    insetX: 4,
    insetY: 3,
    beadW: 24,
    beadH: 18,
    // Target rect in <nav> scroll coordinates
    tx: 0,
    ty: 0,
    tw: 0,
    th: 0,
    // Lead body (also drives glass shell)
    x: 0,
    vx: 0,
    y: 0,
    vy: 0,
    w: 0,
    vw: 0,
    h: 0,
    vh: 0,
    // Trailing liquid body (creates viscous neck / droplet separation)
    tailY: 0,
    tailVy: 0,
    // Micro satellite bead for long jumps
    beadY: 0,
    beadVy: 0,
    // Soft landing wobble spring (scalar around 0)
    squash: 0,
    vSquash: 0,
  });

  useIsomorphicLayoutEffect(() => {
    const navEl = navRef?.current;
    if (!navEl) return undefined;

    const state = animRef.current;

    const setGooFilterActive = (active) => {
      if (state.gooActive === active) return;
      state.gooActive = active;
      const gooEl = gooBoundsRef.current;
      if (gooEl) {
        gooEl.style.filter = active ? `url(#${gooFilterId})` : "none";
      }
    };

    const syncBoundsHeight = () => {
      const rootEl = layerRootRef.current;
      const gooEl = gooBoundsRef.current;
      if (!rootEl || !gooEl) return;
      const fullH = Math.max(navEl.scrollHeight, navEl.clientHeight);
      const px = `${fullH}px`;
      if (rootEl.style.height !== px) rootEl.style.height = px;
      if (gooEl.style.height !== px) gooEl.style.height = px;
    };

    // Commit fixed base box sizes ONCE when target geometry changes (0 layout mutations during animation!)
    const syncBaseDimensions = (tw, th) => {
      if (Math.abs(state.baseW - tw) < 0.25 && Math.abs(state.baseH - th) < 0.25) {
        return;
      }
      const shellEl = shellRef.current;
      const leadEl = leadBlobRef.current;
      const tailEl = tailBlobRef.current;
      const beadEl = beadBlobRef.current;
      if (!shellEl || !leadEl || !tailEl || !beadEl) return;

      const insetX = Math.min(4, tw * 0.08);
      const insetY = 3;
      const coreW = Math.max(14, tw - insetX * 2);
      const coreH = Math.max(14, th - insetY * 2);
      const compactCircle = tw <= 52;
      const beadW = compactCircle
        ? Math.max(12, coreW * 0.52)
        : Math.max(18, Math.min(44, coreW * 0.24));
      const beadH = Math.max(12, coreH * 0.54);

      state.baseW = tw;
      state.baseH = th;
      state.coreW = coreW;
      state.coreH = coreH;
      state.insetX = insetX;
      state.insetY = insetY;
      state.beadW = beadW;
      state.beadH = beadH;

      shellEl.style.width = `${tw.toFixed(2)}px`;
      shellEl.style.height = `${th.toFixed(2)}px`;
      leadEl.style.width = `${coreW.toFixed(2)}px`;
      leadEl.style.height = `${coreH.toFixed(2)}px`;
      tailEl.style.width = `${coreW.toFixed(2)}px`;
      tailEl.style.height = `${coreH.toFixed(2)}px`;
      beadEl.style.width = `${beadW.toFixed(2)}px`;
      beadEl.style.height = `${beadH.toFixed(2)}px`;
    };

    // Pure GPU compositor pass: transform + opacity ONLY (zero width/height layout thrash)
    const applyDom = () => {
      const shellEl = shellRef.current;
      const glintEl = glintRef.current;
      const leadEl = leadBlobRef.current;
      const tailEl = tailBlobRef.current;
      const beadEl = beadBlobRef.current;
      if (!shellEl || !leadEl || !tailEl || !beadEl) return;

      if (!state.visible || state.baseW <= 0 || state.baseH <= 0) {
        shellEl.style.opacity = "0";
        leadEl.style.opacity = "0";
        tailEl.style.opacity = "0";
        beadEl.style.opacity = "0";
        return;
      }

      const deltaY = state.y - state.tailY;
      const absDeltaY = Math.abs(deltaY);
      const speedNorm = Math.min(1, Math.abs(state.vy) / 1350);
      const movingDown = state.vy >= 0;
      const widthRatio = state.w / state.baseW;
      const heightRatio = state.h / state.baseH;

      // Liquid volume-preserving stretch while moving + gentle landing squash
      const stretchY = speedNorm * 0.14 + state.squash;
      const shellScaleY = Math.max(0.92, Math.min(1.18, heightRatio * (1 + stretchY)));
      const shellScaleX = Math.max(0.5, Math.min(1.35, widthRatio * (1 - stretchY * 0.28)));

      // 1. Crisp Smoked Frosted Glass Shell (unfiltered -> 1px hairline stays sharp)
      shellEl.style.opacity = "1";
      shellEl.style.transform = `translate3d(${state.x.toFixed(2)}px, ${state.y.toFixed(2)}px, 0) scale(${shellScaleX.toFixed(4)}, ${shellScaleY.toFixed(4)})`;

      if (glintEl) {
        const glintShiftY = Math.max(-7, Math.min(7, (state.vy / 1200) * 7));
        const glintOpacity = 0.55 + speedNorm * 0.35;
        glintEl.style.opacity = glintOpacity.toFixed(3);
        glintEl.style.transform = `translate3d(0, ${glintShiftY.toFixed(2)}px, 0)`;
      }

      // 2. Inner Gooey Lead Droplet
      const coreX = state.x + state.insetX;
      const coreY = state.y + state.insetY;
      const leadScaleX = widthRatio * (1 - speedNorm * 0.06);
      const leadScaleY = heightRatio * (1 + speedNorm * 0.16);

      leadEl.style.opacity = "1";
      leadEl.style.transform = `translate3d(${coreX.toFixed(2)}px, ${coreY.toFixed(2)}px, 0) scale(${leadScaleX.toFixed(4)}, ${leadScaleY.toFixed(4)})`;

      // 3. Inner Gooey Trailing Droplet (pure scale — zero width/height reflow)
      const tailStretch = Math.min(1, absDeltaY / 88);
      const compactCircle = state.baseW <= 52;
      const tailNarrow = compactCircle ? 1 - tailStretch * 0.22 : 1 - tailStretch * 0.34;
      const tailScaleX = Math.max(0.32, widthRatio * tailNarrow * (1 - tailStretch * 0.12));
      const tailScaleY = heightRatio * (1 - tailStretch * 0.10) * (1 + tailStretch * 0.32);
      const tailTop = state.tailY + state.insetY;

      tailEl.style.opacity = state.gooActive ? "1" : "0";
      tailEl.style.transform = `translate3d(${coreX.toFixed(2)}px, ${tailTop.toFixed(2)}px, 0) scale(${tailScaleX.toFixed(4)}, ${tailScaleY.toFixed(4)})`;

      // 4. Micro Satellite Bead (visible during multi-item jumps)
      const beadSep = Math.abs(state.tailY - state.beadY);
      const beadVisibleRatio =
        state.gooActive && state.travelDist > 68
          ? Math.max(0, Math.min(1, (absDeltaY - 14) / 36))
          : 0;

      if (beadVisibleRatio > 0.02) {
        const beadX = coreX + (state.coreW - state.beadW) * 0.5;
        const dirOffset = movingDown ? -4 : 4;
        const beadTop = state.beadY + state.insetY + (state.coreH - state.beadH) * 0.5 + dirOffset;
        const beadScale = 0.55 + beadVisibleRatio * 0.45;
        const beadStretchY = 1 + Math.min(0.4, beadSep / 95);

        beadEl.style.opacity = beadVisibleRatio.toFixed(3);
        beadEl.style.transform = `translate3d(${beadX.toFixed(2)}px, ${beadTop.toFixed(2)}px, 0) scale(${beadScale.toFixed(4)}, ${(beadScale * beadStretchY).toFixed(4)})`;
      } else {
        beadEl.style.opacity = "0";
      }
    };

    const stopLoop = () => {
      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
    };

    const tick = (ts) => {
      const dtRaw = state.lastTs ? (ts - state.lastTs) / 1000 : 1 / 60;
      state.lastTs = ts;
      const dt = Math.min(0.032, Math.max(0.004, dtRaw));

      const p = state.params;
      const prevDistToTarget = state.ty - state.y;

      [state.x, state.vx] = stepSpring(state.x, state.vx, state.tx, 290, 25, dt);
      [state.y, state.vy] = stepSpring(
        state.y,
        state.vy,
        state.ty,
        p.leadStiffness,
        p.leadDamping,
        dt
      );
      [state.w, state.vw] = stepSpring(state.w, state.vw, state.tw, 290, 25, dt);
      [state.h, state.vh] = stepSpring(state.h, state.vh, state.th, 290, 25, dt);

      [state.tailY, state.tailVy] = stepSpring(
        state.tailY,
        state.tailVy,
        state.ty,
        p.tailStiffness,
        p.tailDamping,
        dt
      );
      [state.beadY, state.beadVy] = stepSpring(
        state.beadY,
        state.beadVy,
        state.tailY,
        p.beadStiffness,
        p.beadDamping,
        dt
      );

      // Subtle damped landing cushion
      const nextDistToTarget = state.ty - state.y;
      const crossed =
        (prevDistToTarget > 0 && nextDistToTarget <= 0) ||
        (prevDistToTarget < 0 && nextDistToTarget >= 0);
      if (crossed && Math.abs(state.vy) > 90) {
        const impact = Math.min(0.055, Math.abs(state.vy) / 9500);
        state.vSquash -= impact * 18;
      }
      [state.squash, state.vSquash] = stepSpring(
        state.squash,
        state.vSquash,
        0,
        240,
        15.5,
        dt
      );

      applyDom();

      const settled =
        Math.abs(state.x - state.tx) < 0.15 &&
        Math.abs(state.y - state.ty) < 0.15 &&
        Math.abs(state.w - state.tw) < 0.15 &&
        Math.abs(state.h - state.th) < 0.15 &&
        Math.abs(state.tailY - state.ty) < 0.25 &&
        Math.abs(state.beadY - state.ty) < 0.4 &&
        Math.abs(state.vy) < 1.2 &&
        Math.abs(state.tailVy) < 1.2 &&
        Math.abs(state.squash) < 0.0015 &&
        Math.abs(state.vSquash) < 0.015;

      if (settled) {
        state.x = state.tx;
        state.y = state.ty;
        state.w = state.tw;
        state.h = state.th;
        state.tailY = state.ty;
        state.beadY = state.ty;
        state.vx = 0;
        state.vy = 0;
        state.vw = 0;
        state.vh = 0;
        state.tailVy = 0;
        state.beadVy = 0;
        state.squash = 0;
        state.vSquash = 0;
        state.travelDist = 0;
        setGooFilterActive(false);
        applyDom();
        state.rafId = null;
        return;
      }

      state.rafId = requestAnimationFrame(tick);
    };

    const measureAndAnimate = (snapImmediate = false) => {
      syncBoundsHeight();

      const itemEl = activeHref ? itemRefs.current.get(activeHref) : null;
      if (!itemEl) {
        state.visible = false;
        setGooFilterActive(false);
        stopLoop();
        applyDom();
        return;
      }

      const navRect = navEl.getBoundingClientRect();
      const itemRect = itemEl.getBoundingClientRect();
      if (itemRect.width <= 0 || itemRect.height <= 0) {
        return;
      }

      const nextTx = itemRect.left - navRect.left + navEl.scrollLeft;
      const nextTy = itemRect.top - navRect.top + navEl.scrollTop;
      const nextTw = itemRect.width;
      const nextTh = itemRect.height;

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      syncBaseDimensions(nextTw, nextTh);

      state.tx = nextTx;
      state.ty = nextTy;
      state.tw = nextTw;
      state.th = nextTh;
      state.visible = true;

      if (!state.initialized || snapImmediate || reducedMotion) {
        state.initialized = true;
        state.x = nextTx;
        state.y = nextTy;
        state.w = nextTw;
        state.h = nextTh;
        state.tailY = nextTy;
        state.beadY = nextTy;
        state.vx = 0;
        state.vy = 0;
        state.vw = 0;
        state.vh = 0;
        state.tailVy = 0;
        state.beadVy = 0;
        state.squash = 0;
        state.vSquash = 0;
        state.travelDist = 0;
        setGooFilterActive(false);
        stopLoop();
        applyDom();
        onReadyRef.current?.();
        return;
      }

      const dist = Math.abs(nextTy - state.y);
      state.travelDist = Math.max(dist, Math.abs(nextTy - state.tailY));
      state.params = selectSpringParams(state.travelDist);

      if (state.travelDist > 1 || Math.abs(nextTw - state.w) > 1 || Math.abs(nextTx - state.x) > 1) {
        setGooFilterActive(state.travelDist > 4);
        if (state.rafId === null) {
          state.lastTs = 0;
          state.rafId = requestAnimationFrame(tick);
        }
      } else {
        setGooFilterActive(false);
        applyDom();
      }
      onReadyRef.current?.();
    };

    measureAndAnimate(false);

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        measureAndAnimate(false);
      });
      ro.observe(navEl);
    }

    const handleResize = () => measureAndAnimate(true);
    window.addEventListener("resize", handleResize);

    return () => {
      stopLoop();
      ro?.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [activeHref, isCompact, isMobileDrawer, navRef, itemRefs, gooFilterId]);

  return (
    <div
      ref={layerRootRef}
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 right-0 z-0 overflow-visible"
    >
      {/* Scoped SVG Gooey Metaball Filter — applied dynamically ONLY during active droplet flight */}
      <svg
        className="pointer-events-none absolute size-0 overflow-hidden"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter id={gooFilterId} colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="6.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Layer 1: Inner Liquid Droplet Core (filter toggled on only while flying -> 0ms idle SVG cost) */}
      <div className="pointer-events-none absolute inset-0 opacity-[0.26]">
        <div
          ref={gooBoundsRef}
          className="pointer-events-none absolute top-0 left-0 right-0"
        >
          <div
            ref={beadBlobRef}
            className="absolute top-0 left-0 rounded-full origin-center will-change-transform"
            style={{
              opacity: 0,
              background: "linear-gradient(180deg, #9b87f5 0%, #6d78f6 100%)",
            }}
          />
          <div
            ref={tailBlobRef}
            className="absolute top-0 left-0 rounded-full origin-center will-change-transform"
            style={{
              opacity: 0,
              background: "linear-gradient(120deg, #8e78f6 0%, #6673f2 65%, #5b63d9 100%)",
            }}
          />
          <div
            ref={leadBlobRef}
            className="absolute top-0 left-0 rounded-full origin-center will-change-transform"
            style={{
              opacity: 0,
              background: "linear-gradient(95deg, #9580f8 0%, #717bf6 58%, #5e66dc 100%)",
            }}
          />
        </div>
      </div>

      {/* Layer 2: Crisp Smoked Frosted Glass Shell (no nested backdrop-filter inside Sidebar -> 0 iGPU stall) */}
      <div
        ref={shellRef}
        className="pointer-events-none absolute top-0 left-0 rounded-full border border-violet-300/24 origin-center will-change-transform overflow-hidden"
        style={{
          opacity: 0,
          background:
            "linear-gradient(95deg, rgba(139, 92, 246, 0.12) 0%, rgba(99, 102, 241, 0.065) 56%, rgba(255, 255, 255, 0.015) 100%)",
          boxShadow:
            "inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(124, 106, 230, 0.12), 0 8px 22px -10px rgba(99, 102, 241, 0.38)",
        }}
      >
        <div
          ref={glintRef}
          className="pointer-events-none absolute inset-0 rounded-full will-change-transform"
          style={{
            opacity: 0.55,
            background:
              "radial-gradient(62% 85% at 18% 50%, rgba(196, 181, 253, 0.16) 0%, rgba(129, 140, 248, 0.05) 48%, transparent 78%)",
          }}
        />
      </div>
    </div>
  );
}
