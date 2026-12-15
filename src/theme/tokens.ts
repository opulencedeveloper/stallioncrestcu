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
// 0 except on phones with a bottom navigation (see MuiCssBaseline).
export const bottomNavHeightVar = "--bottom-nav-height";
export const bottomNavHeightPx = 80;
// The same for the rail (tablet) and the sidebar (desktop) beside the page.
export const sideNavWidthVar = "--side-nav-width";
export const sideNavWidthPx = { rail: 80, sidebar: 280 } as const;

// App bar buttons keep their label on one line on phones: the icon goes,
// not the word.
export const hideIconOnPhones = { "& .MuiButton-startIcon": { display: { xs: "none", sm: "inherit" } } } as const;
