"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Pure virtual window math for 1D tables and multi-column grids.
 * Exported for unit testing and rAF boundary checks before triggering React state updates.
 */
export function computeVirtualRange({
  count,
  rowHeight = 44,
  viewportHeight = 480,
  scrollTop = 0,
  overscan = 4,
  threshold = 12,
  columns = 1,
}) {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));
  const safeCols = Math.max(1, Math.floor(Number(columns) || 1));
  const safeRowHeight = Math.max(1, Number(rowHeight) || 44);
  const safeOverscan = Math.max(0, Math.floor(Number(overscan) ?? 4));
  const safeThreshold = Math.max(0, Math.floor(Number(threshold) ?? 12));

  const totalRows = Math.ceil(safeCount / safeCols);
  const totalHeight = totalRows * safeRowHeight;

  if (safeCount <= safeThreshold || totalRows === 0) {
    return {
      isVirtualized: false,
      startIndex: 0,
      endIndex: safeCount,
      startRow: 0,
      endRow: totalRows,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight,
      totalRows,
    };
  }

  const safeScrollTop = Math.max(0, Number(scrollTop) || 0);
  const safeViewport = Math.max(safeRowHeight, Number(viewportHeight) || 480);

  const rawStartRow = Math.min(
    Math.max(0, totalRows - 1),
    Math.floor(safeScrollTop / safeRowHeight)
  );
  const visibleRows = Math.max(1, Math.ceil(safeViewport / safeRowHeight));

  const startRow = Math.max(0, rawStartRow - safeOverscan);
  const endRow = Math.min(totalRows, rawStartRow + visibleRows + safeOverscan);

  const startIndex = startRow * safeCols;
  const endIndex = Math.min(safeCount, endRow * safeCols);

  const topSpacerHeight = startRow * safeRowHeight;
  const bottomSpacerHeight = Math.max(0, (totalRows - endRow) * safeRowHeight);

  return {
    isVirtualized: true,
    startIndex,
    endIndex,
    startRow,
    endRow,
    topSpacerHeight,
    bottomSpacerHeight,
    totalHeight,
    totalRows,
  };
}

function isElementScrollableY(el) {
  if (!el || typeof window === "undefined") return false;
  const style = window.getComputedStyle(el);
  const overflowY = style?.overflowY || "";
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

/**
 * Zero-dependency React virtualization hook for heavy tables and lists.
 * - Exposes a callback `containerRef` (React 19 `react-hooks/refs` compliant).
 * - Uses rAF-throttled passive scroll listeners and only commits React state when `(startRow, endRow)` changes.
 */
export function useVirtualList({
  count,
  rowHeight = 44,
  overscan = 4,
  threshold = 12,
  columns = 1,
  defaultViewportHeight = 480,
}) {
  const elementRef = useRef(null);
  const [containerEl, setContainerEl] = useState(null);
  const [scrollState, setScrollState] = useState({
    scrollTop: 0,
    viewportHeight: defaultViewportHeight,
  });

  const containerRef = useCallback((node) => {
    elementRef.current = node;
    setContainerEl(node);
  }, []);

  const range = useMemo(
    () =>
      computeVirtualRange({
        count,
        rowHeight,
        viewportHeight: scrollState.viewportHeight,
        scrollTop: scrollState.scrollTop,
        overscan,
        threshold,
        columns,
      }),
    [
      count,
      rowHeight,
      scrollState.viewportHeight,
      scrollState.scrollTop,
      overscan,
      threshold,
      columns,
    ]
  );

  const activeRangeRef = useRef(range);

  useEffect(() => {
    activeRangeRef.current = range;
  }, [range]);

  useEffect(() => {
    const el = containerEl || elementRef.current;
    if (!el || typeof window === "undefined") return undefined;

    const selfScrollable = isElementScrollableY(el);
    const scrollTarget = selfScrollable
      ? el
      : el.closest("main") || window;

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      let nextScrollTop = 0;
      let nextViewport = defaultViewportHeight;

      if (selfScrollable) {
        nextScrollTop = el.scrollTop;
        nextViewport = el.clientHeight || defaultViewportHeight;
      } else if (scrollTarget === window) {
        const rect = el.getBoundingClientRect();
        nextScrollTop = Math.max(0, -rect.top);
        nextViewport = window.innerHeight || defaultViewportHeight;
      } else if (scrollTarget && scrollTarget.getBoundingClientRect) {
        const rect = el.getBoundingClientRect();
        const parentRect = scrollTarget.getBoundingClientRect();
        nextScrollTop = Math.max(0, parentRect.top - rect.top);
        nextViewport = scrollTarget.clientHeight || defaultViewportHeight;
      }

      const nextRange = computeVirtualRange({
        count,
        rowHeight,
        viewportHeight: nextViewport,
        scrollTop: nextScrollTop,
        overscan,
        threshold,
        columns,
      });

      const cur = activeRangeRef.current;
      if (
        nextRange.startRow !== cur.startRow ||
        nextRange.endRow !== cur.endRow ||
        nextRange.isVirtualized !== cur.isVirtualized
      ) {
        activeRangeRef.current = nextRange;
        setScrollState({
          scrollTop: nextScrollTop,
          viewportHeight: nextViewport,
        });
      }
    };

    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(measure);
    };

    onScrollOrResize();

    scrollTarget.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onScrollOrResize);
      ro.observe(
        selfScrollable
          ? el
          : scrollTarget === window
            ? document.documentElement
            : scrollTarget
      );
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      scrollTarget.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      if (ro) ro.disconnect();
    };
  }, [
    containerEl,
    count,
    rowHeight,
    overscan,
    threshold,
    columns,
    defaultViewportHeight,
  ]);

  const scrollToIndex = useCallback(
    (index) => {
      const el = elementRef.current;
      if (!el) return;
      const safeCols = Math.max(1, Math.floor(Number(columns) || 1));
      const targetRow = Math.floor(Math.max(0, index) / safeCols);
      const targetTop = targetRow * rowHeight;
      if (isElementScrollableY(el)) {
        el.scrollTo({ top: targetTop, behavior: "smooth" });
      }
    },
    [columns, rowHeight]
  );

  return {
    containerRef,
    ...range,
    scrollToIndex,
  };
}

export default useVirtualList;
