import { describe, it, expect } from "vitest";
import { computeVirtualRange } from "@/shared/hooks/useVirtualList";

describe("computeVirtualRange", () => {
  it("bypasses virtualization when item count is at or below threshold", () => {
    const res = computeVirtualRange({
      count: 10,
      rowHeight: 45,
      viewportHeight: 450,
      scrollTop: 0,
      overscan: 4,
      threshold: 12,
    });
    expect(res.isVirtualized).toBe(false);
    expect(res.startIndex).toBe(0);
    expect(res.endIndex).toBe(10);
    expect(res.topSpacerHeight).toBe(0);
    expect(res.bottomSpacerHeight).toBe(0);
    expect(res.totalHeight).toBe(450);
  });

  it("computes initial window and bottom spacer at scrollTop = 0", () => {
    const res = computeVirtualRange({
      count: 100,
      rowHeight: 45,
      viewportHeight: 450, // 10 visible rows
      scrollTop: 0,
      overscan: 4,
      threshold: 12,
    });
    expect(res.isVirtualized).toBe(true);
    expect(res.startRow).toBe(0);
    expect(res.endRow).toBe(14); // 10 visible + 4 overscan
    expect(res.startIndex).toBe(0);
    expect(res.endIndex).toBe(14);
    expect(res.topSpacerHeight).toBe(0);
    expect(res.bottomSpacerHeight).toBe((100 - 14) * 45);
    expect(res.totalHeight).toBe(4500);
  });

  it("computes symmetric overscan and exact top/bottom spacers mid-scroll", () => {
    const res = computeVirtualRange({
      count: 100,
      rowHeight: 50,
      viewportHeight: 400, // 8 visible rows
      scrollTop: 1000, // rawStartRow = 20
      overscan: 3,
      threshold: 10,
    });
    expect(res.isVirtualized).toBe(true);
    expect(res.startRow).toBe(17); // 20 - 3
    expect(res.endRow).toBe(31); // 20 + 8 + 3
    expect(res.topSpacerHeight).toBe(17 * 50);
    expect(res.bottomSpacerHeight).toBe((100 - 31) * 50);
    expect(res.topSpacerHeight + (res.endRow - res.startRow) * 50 + res.bottomSpacerHeight).toBe(
      res.totalHeight
    );
  });

  it("clamps endRow and sets bottomSpacerHeight = 0 at bottom of scroll", () => {
    const res = computeVirtualRange({
      count: 40,
      rowHeight: 45,
      viewportHeight: 450,
      scrollTop: 1600,
      overscan: 4,
      threshold: 10,
    });
    expect(res.endRow).toBe(40);
    expect(res.endIndex).toBe(40);
    expect(res.bottomSpacerHeight).toBe(0);
  });

  it("supports multi-column grids (columns = 2)", () => {
    const res = computeVirtualRange({
      count: 45,
      rowHeight: 60,
      viewportHeight: 300, // 5 visible rows
      scrollTop: 240, // rawStartRow = 4
      overscan: 2,
      threshold: 12,
      columns: 2,
    });
    expect(res.totalRows).toBe(23); // ceil(45 / 2)
    expect(res.startRow).toBe(2); // 4 - 2
    expect(res.endRow).toBe(11); // 4 + 5 + 2
    expect(res.startIndex).toBe(4); // 2 * 2
    expect(res.endIndex).toBe(22); // 11 * 2
    expect(res.topSpacerHeight).toBe(2 * 60);
    expect(res.bottomSpacerHeight).toBe((23 - 11) * 60);
  });
});
