// Design tokens from docs/design.md (light theme only until Phase 7, D22).
// Contrast pairs are re-checked by tests/unit/theme/contrast.test.ts.

export const colorTokens = {
  primary: "#1B3A6B",
  onPrimary: "#FFFFFF",
  primaryContainer: "#DCE5F7",
  onPrimaryContainer: "#0E2448",
  secondary: "#3A55C4",
  onSecondary: "#FFFFFF",
  tertiary: "#D9A92B",
  onTertiary: "#2B2000",
  tertiaryContainer: "#FFF0C7",
  onTertiaryContainer: "#3D2E00",
  surface: "#FFFFFF",
  surfaceContainer: "#F4F5F7",
  onSurface: "#1A1C20",
  onSurfaceVariant: "#545964",
  outline: "#767A84",
  outlineVariant: "#DADCE1",
  error: "#B3261E",
  onError: "#FFFFFF",
  success: "#1E6B3A",
  warning: "#8A5300",
} as const;

// Pairs that must meet WCAG 2.1 AA: 4.5:1 for text, 3:1 for UI parts.
export const contrastPairs: { fg: keyof typeof colorTokens; bg: keyof typeof colorTokens; min: number }[] = [
  { fg: "onSurface", bg: "surface", min: 4.5 },
  { fg: "onSurface", bg: "surfaceContainer", min: 4.5 },
  { fg: "onSurfaceVariant", bg: "surface", min: 4.5 },
  { fg: "onSurfaceVariant", bg: "surfaceContainer", min: 4.5 },
  { fg: "onPrimary", bg: "primary", min: 4.5 },
  { fg: "onPrimaryContainer", bg: "primaryContainer", min: 4.5 },
  { fg: "secondary", bg: "surface", min: 4.5 },
  { fg: "secondary", bg: "surfaceContainer", min: 4.5 },
  { fg: "onSecondary", bg: "secondary", min: 4.5 },
  { fg: "onTertiary", bg: "tertiary", min: 4.5 },
  { fg: "onTertiaryContainer", bg: "tertiaryContainer", min: 4.5 },
  { fg: "error", bg: "surface", min: 4.5 },
  { fg: "onError", bg: "error", min: 4.5 },
  { fg: "success", bg: "surface", min: 4.5 },
  { fg: "warning", bg: "surface", min: 4.5 },
  { fg: "outline", bg: "surface", min: 3 },
  { fg: "outline", bg: "surfaceContainer", min: 3 },
];

// Phase 7A (design.md §13.3): the dark bands of the public pages, the
// public header and footer, and the auth brand panel. Never used by the
// signed-in member app or the staff console.
export const darkBandTokens = {
  canvasDark: "#000000",
  surfaceElevatedDark: "#16181A",
  onDark: "#FFFFFF",
  onDarkMuted: "#B4B9C2",
  // Decoration only, never a boundary that carries meaning.
  hairlineDark: "#2E3135",
} as const;

// Every pair the public pages use, light and dark tokens together.
type AnyToken = keyof typeof colorTokens | keyof typeof darkBandTokens;
export const publicContrastPairs: { fg: AnyToken; bg: AnyToken; min: number; what: string }[] = [
  { fg: "onDark", bg: "canvasDark", min: 4.5, what: "text on black" },
  { fg: "onDark", bg: "surfaceElevatedDark", min: 4.5, what: "text on a dark card" },
  { fg: "onDarkMuted", bg: "canvasDark", min: 4.5, what: "secondary text on black" },
  { fg: "onDarkMuted", bg: "surfaceElevatedDark", min: 4.5, what: "secondary text on a dark card" },
  { fg: "tertiary", bg: "canvasDark", min: 4.5, what: "gold on black" },
  { fg: "canvasDark", bg: "tertiary", min: 4.5, what: "black text on gold" },
  { fg: "tertiary", bg: "surfaceElevatedDark", min: 3, what: "the gold stamp on a dark card" },
  { fg: "primary", bg: "surface", min: 4.5, what: "navy on white" },
  { fg: "onPrimary", bg: "primary", min: 4.5, what: "the navy pill" },
  { fg: "canvasDark", bg: "onDark", min: 4.5, what: "the white pill" },
  { fg: "onDark", bg: "canvasDark", min: 3, what: "the focus ring on black" },
  { fg: "onDark", bg: "surfaceElevatedDark", min: 3, what: "the focus ring on a dark card" },
  { fg: "secondary", bg: "surface", min: 3, what: "the focus ring on white" },
  { fg: "outline", bg: "surface", min: 3, what: "auth input borders" },
];

export const anyToken = (name: AnyToken): string => (name in darkBandTokens ? darkBandTokens[name as keyof typeof darkBandTokens] : colorTokens[name as keyof typeof colorTokens]);

// Phase 7A public shapes and sizes (design.md §13.4, §13.5).
export const publicTokens = {
  cardRadiusPx: 20,
  inputRadiusPx: 12,
  bandPaddingPx: { phone: 64, desktop: 88 },
  contentMaxPx: 1280,
  heroPillPx: 56,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
} as const;

// 8 px grid: theme.spacing(n) = 8n px.
export const spacingUnit = 8;

export const shapeTokens = { xs: 4, sm: 8, md: 12, lg: 16, xl: 28, full: 9999 } as const;

// MD3 window classes (design.md §7).
export const breakpointTokens = { xs: 0, sm: 600, md: 840, lg: 1200, xl: 1600 } as const;

// Every interactive element is at least this big (design.md §11).
export const minTargetPx = 48;

// Above MUI's app bar 1100, drawer 1200, modal 1300, snackbar 1400 and
// tooltip 1500, so nothing ever covers the footer line (design.md §9).
export const siteNoticeZIndex = 1600;
// Two lines of it, for a narrow phone or large text.
export const siteNoticeHeightPx = 48;
// The public header shows its page links from this width on (design.md §13.6).
export const publicHeaderWidePx = 1000;
// 0 except on phones with a bottom navigation (see MuiCssBaseline).
export const bottomNavHeightVar = "--bottom-nav-height";
export const bottomNavHeightPx = 80;
// The same for the rail (tablet) and the sidebar (desktop) beside the page.
export const sideNavWidthVar = "--side-nav-width";
export const sideNavWidthPx = { rail: 80, sidebar: 280 } as const;

// App bar buttons keep their label on one line on phones: the icon goes,
// not the word.
export const hideIconOnPhones = { "& .MuiButton-startIcon": { display: { xs: "none", sm: "inherit" } } } as const;
