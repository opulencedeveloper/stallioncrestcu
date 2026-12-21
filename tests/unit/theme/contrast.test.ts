import { describe, expect, it } from "vitest";
import { anyToken, colorTokens, contrastPairs, darkBandTokens, minTargetPx, publicContrastPairs } from "@/theme/tokens";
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

describe("Phase 7A dark-band tokens and public pairs (design.md §13.3)", () => {
  it.each(publicContrastPairs.map((p) => [p.what, p.fg, p.bg, p.min] as const))("%s: %s on %s ≥ %d:1", (_what, fg, bg, min) => {
    expect(contrast(anyToken(fg), anyToken(bg))).toBeGreaterThanOrEqual(min);
  });

  it("matches the documented ratios", () => {
    const ratio = (fg: Parameters<typeof anyToken>[0], bg: Parameters<typeof anyToken>[0]) => contrast(anyToken(fg), anyToken(bg));
    expect(ratio("onDark", "surfaceElevatedDark")).toBeCloseTo(17.8, 1);
    expect(ratio("onDarkMuted", "canvasDark")).toBeCloseTo(10.66, 1);
    expect(ratio("onDarkMuted", "surfaceElevatedDark")).toBeCloseTo(9.04, 1);
    expect(ratio("tertiary", "canvasDark")).toBeCloseTo(9.66, 1);
    expect(ratio("tertiary", "surfaceElevatedDark")).toBeCloseTo(8.19, 1);
  });

  it("the canvas is true black, and secondary is not used as a ring on it", () => {
    expect(darkBandTokens.canvasDark).toBe("#000000");
    expect(contrast(colorTokens.secondary, darkBandTokens.canvasDark)).toBeLessThan(3.5);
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

  // The 5B keyboard walkthrough: the certificate terms box showed no focus.
  // A checkbox shows a ring when focused from the keyboard, as a radio.
  it("shows a focus ring on checkboxes and radios", () => {
    for (const name of ["MuiCheckbox", "MuiRadio"] as const) {
      const root = theme.components?.[name]?.styleOverrides?.root as Record<string, Record<string, unknown>>;
      expect(String(root["&.Mui-focusVisible"]?.outline), name).toMatch(/^3px solid /);
    }
  });

  // A two-line text box is 46 px tall: the 5B walkthrough found the staff
  // note at 320 px. Every multiline field is a 48 px target at least.
  it("makes every multiline text box at least 48 px tall", () => {
    const multiline = theme.components?.MuiInputBase?.styleOverrides?.multiline as Record<string, Record<string, unknown>> | undefined;
    expect(multiline?.["& textarea"]?.minHeight).toBe(minTargetPx);
  });
});

// The theme defines no "info" colour, so MUI's own light blue (#0288D1,
// 3.9:1 on white) would show: a Frozen card chip failed axe at 320 px in
// the 5A walkthrough. Alerts keep severity="info": dark text on a light fill.
describe("no component colours text or outlines with a colour the theme doesn't define", () => {
  it("never uses info as a color", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const files = (readdirSync("src", { recursive: true }) as string[]).filter((file) => file.endsWith(".tsx"));
    const found = files.filter((file) => /color=\{?["']info["']|:\s*["']info["']/.test(readFileSync(path.join("src", file), "utf8")));
    expect(found).toEqual([]);
  });
});
