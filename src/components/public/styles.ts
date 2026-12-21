import {
  colorTokens as c,
  darkBandTokens as d,
  publicTokens as p,
} from "@/theme/tokens";

// Shared styles of the public pages (design.md §13). Only the public and
// auth layouts use them.

export type Tone = "dark" | "light" | "soft";

export const bandColors: Record<
  Tone,
  { bgcolor: string; color: string; muted: string }
> = {
  dark: { bgcolor: d.canvasDark, color: d.onDark, muted: d.onDarkMuted },
  light: { bgcolor: c.surface, color: c.onSurface, muted: c.onSurfaceVariant },
  soft: {
    bgcolor: c.surfaceContainer,
    color: c.onSurface,
    muted: c.onSurfaceVariant,
  },
};

// Focus ring: white on dark (21:1), secondary on white (6.41:1).
export const focusRing = (tone: Tone) => ({
  "&:focus-visible, &.Mui-focusVisible": {
    outline: `3px solid ${tone === "dark" ? d.onDark : c.secondary}`,
    outlineOffset: 2,
  },
});

// Fade and rise, once (design.md §13.8). Transform and opacity only. The
// keyframes are global styles of PublicScope (Emotion's keyframes() runs
// only on the client, and these styles are used by server components).
export const rise = "sc-public-rise";
export const riseKeyframes = {
  [`@keyframes ${rise}`]: {
    from: { opacity: 0, transform: "translateY(16px)" },
    to: { opacity: 1, transform: "none" },
  },
};

const reduced = "@media (prefers-reduced-motion: reduce)";

// The hero's items: staggered by `order` (0, 1, 2, 3).
export const heroItem = (order: number) => ({
  animation: `${rise} 600ms ${p.easing} ${order * 80}ms both`,
  [reduced]: { animation: "none" },
});

export const display = {
  hero: {
    fontSize: "clamp(40px, 7vw + 1rem, 96px)",
    lineHeight: 1.02,
    letterSpacing: "-0.02em",
    fontWeight: 600,
  },
  page: {
    fontSize: "clamp(36px, 5vw + 1rem, 72px)",
    lineHeight: 1.05,
    letterSpacing: "-0.02em",
    fontWeight: 600,
  },
  section: {
    fontSize: "clamp(32px, 4vw + 1rem, 56px)",
    lineHeight: 1.08,
    letterSpacing: "-0.015em",
    fontWeight: 600,
  },
  card: {
    fontSize: "1.5rem",
    lineHeight: 1.25,
    letterSpacing: "-0.01em",
    fontWeight: 600,
  },
  prose: { fontSize: "1.125rem", lineHeight: 1.56 },
} as const;

export const bandPadding = {
  py: { xs: `${p.bandPaddingPx.phone}px`, md: `${p.bandPaddingPx.desktop}px` },
};
export const contentWidth = {
  maxWidth: p.contentMaxPx,
  mx: "auto",
  px: { xs: 2, sm: 3, md: 4 },
};

// Up to `most` cards beside each other, fewer when the text is enlarged and
// a column would be narrower than its words (200% text, §13.4).
export const cardColumns = (most: number) =>
  `repeat(auto-fit, minmax(max((100% - ${(most - 1) * 24}px) / ${most}, min(100%, 15rem)), 1fr))`;
