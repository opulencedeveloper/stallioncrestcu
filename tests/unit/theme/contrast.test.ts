import { describe, expect, it } from "vitest";
import { colorTokens, contrastPairs, minTargetPx } from "@/theme/tokens";
import { theme } from "@/theme/theme";

// WCAG 2.1 relative luminance and contrast ratio.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("design tokens meet WCAG 2.1 AA (design.md §2)", () => {
  it.each(contrastPairs.map((p) => [p.fg, p.bg, p.min] as const))("%s on %s ≥ %d:1", (fg, bg, min) => {
    expect(contrast(colorTokens[fg], colorTokens[bg])).toBeGreaterThanOrEqual(min);
  });

  it("matches the documented ratios", () => {
    expect(contrast(colorTokens.onSurface, colorTokens.surface)).toBeCloseTo(17.06, 1);
    expect(contrast(colorTokens.onSurfaceVariant, colorTokens.surfaceContainer)).toBeCloseTo(6.44, 1);
    expect(contrast(colorTokens.outline, colorTokens.surface)).toBeCloseTo(4.3, 1);
  });
});

describe("theme", () => {
  it("is light only (D22) with 48 px buttons and an 8 px grid", () => {
    expect(theme.palette.mode).toBe("light");
    // With CSS variables on, spacing is "var(--mui-spacing, 8px)".
    expect(theme.spacing(1)).toMatch(/\b8px\b/);
    expect(theme.spacing(2)).toBe("calc(2 * var(--mui-spacing, 8px))");
    const button = theme.components?.MuiButton?.styleOverrides?.root as Record<string, unknown>;
    expect(button.minHeight).toBe(minTargetPx);
    expect(theme.typography.button.textTransform).toBe("none");
  });
});
