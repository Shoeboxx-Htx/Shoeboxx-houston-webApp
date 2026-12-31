import { describe, expect, it } from "vitest";
import { fitWithin, visibleBounds } from "@/lib/logo-prep";

function image(width: number, height: number, visible: [number, number, number?][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y, alpha = 255] of visible) data[(y * width + x) * 4 + 3] = alpha;
  return data;
}

describe("logo prep", () => {
  it("cuts empty edges down to the visible part", () => {
    expect(visibleBounds(image(10, 8, [[3, 2], [6, 5]]), 10, 8)).toEqual({ x: 3, y: 2, width: 4, height: 4 });
  });
  it("ignores near-invisible specks and reports an empty image", () => {
    expect(visibleBounds(image(5, 5, [[0, 0, 4], [2, 2]]), 5, 5)).toEqual({ x: 2, y: 2, width: 1, height: 1 });
    expect(visibleBounds(image(5, 5, []), 5, 5)).toBeNull();
  });
  it("keeps a solid image whole", () => {
    expect(visibleBounds(new Uint8ClampedArray(3 * 2 * 4).fill(255), 3, 2)).toEqual({ x: 0, y: 0, width: 3, height: 2 });
  });
  it("shrinks to fit without changing shape, and never enlarges", () => {
    expect(fitWithin(2000, 1000, 960, 240)).toEqual({ width: 480, height: 240 });
    expect(fitWithin(3000, 300, 960, 240)).toEqual({ width: 960, height: 96 });
    expect(fitWithin(100, 50, 960, 240)).toEqual({ width: 100, height: 50 });
  });
});
