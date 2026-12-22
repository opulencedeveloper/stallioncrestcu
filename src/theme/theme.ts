"use client";

import { createTheme } from "@mui/material/styles";
import NextLink from "next/link";
import { breakpointTokens, colorTokens as c, bottomNavHeightPx, bottomNavHeightVar, minTargetPx, shapeTokens, sideNavWidthPx, sideNavWidthVar, siteNoticeHeightPx, spacingUnit } from "./tokens";

declare module "@mui/material/styles" {
  interface Palette {
    tertiary: Palette["primary"];
    surfaceContainer: string;
    outline: string;
    outlineVariant: string;
  }
  interface PaletteOptions {
    tertiary?: PaletteOptions["primary"];
    surfaceContainer?: string;
    outline?: string;
    outlineVariant?: string;
  }
}

declare module "@mui/material/Button" {
  interface ButtonPropsColorOverrides {
    tertiary: true;
  }
}

const fontFamily = 'var(--font-geist-sans), system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

// Visible 3 px focus ring in `secondary` with a 2 px offset (design.md §11).
const focusRing = {
  "&.Mui-focusVisible, &:focus-visible": { outline: `3px solid ${c.secondary}`, outlineOffset: 2 },
};

export const theme = createTheme({
  cssVariables: true,
  breakpoints: { values: { ...breakpointTokens } },
  spacing: spacingUnit,
  shape: { borderRadius: shapeTokens.sm },
  palette: {
    mode: "light",
    primary: { main: c.primary, contrastText: c.onPrimary, light: c.primaryContainer, dark: c.onPrimaryContainer },
    secondary: { main: c.secondary, contrastText: c.onSecondary },
    tertiary: { main: c.tertiary, contrastText: c.onTertiary, light: c.tertiaryContainer, dark: c.onTertiaryContainer },
    error: { main: c.error, contrastText: c.onError },
    success: { main: c.success, contrastText: "#FFFFFF" },
    warning: { main: c.warning, contrastText: "#FFFFFF" },
    background: { default: c.surface, paper: c.surface },
    text: { primary: c.onSurface, secondary: c.onSurfaceVariant },
    divider: c.outlineVariant,
    surfaceContainer: c.surfaceContainer,
    outline: c.outline,
    outlineVariant: c.outlineVariant,
  },
  typography: {
    fontFamily,
    htmlFontSize: 16,
    // MD3 roles mapped to MUI variants (design.md §3). Sizes in rem so text
    // follows the browser setting.
    h1: { fontSize: "2rem", lineHeight: 1.25, fontWeight: 600 },
    h2: { fontSize: "1.75rem", lineHeight: 1.2857, fontWeight: 600 },
    h3: { fontSize: "1.5rem", lineHeight: 1.3333, fontWeight: 600 },
    h4: { fontSize: "1.375rem", lineHeight: 1.2727, fontWeight: 600 },
    h5: { fontSize: "1rem", lineHeight: 1.5, fontWeight: 600 },
    h6: { fontSize: "0.875rem", lineHeight: 1.4286, fontWeight: 600 },
    subtitle1: { fontSize: "1rem", lineHeight: 1.5, fontWeight: 500 },
    subtitle2: { fontSize: "0.875rem", lineHeight: 1.4286, fontWeight: 600 },
    body1: { fontSize: "1rem", lineHeight: 1.5 },
    body2: { fontSize: "0.875rem", lineHeight: 1.4286 },
    caption: { fontSize: "0.75rem", lineHeight: 1.3333 },
    button: { fontSize: "0.875rem", lineHeight: 1.4286, fontWeight: 600, textTransform: "none" },
    overline: { fontSize: "0.75rem", lineHeight: 1.3333, fontWeight: 600, letterSpacing: "0.06em" },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        // Anchors and keyboard focus stop below the sticky app bar and above
        // the footer line and bottom navigation instead of under them.
        html: {
          [bottomNavHeightVar]: "0px",
          [sideNavWidthVar]: "0px",
          scrollPaddingTop: 72,
          // In rem, so it grows with the text as the footer line does: the
          // same 56 px at the usual size, and enough at 200% text, where the
          // line is taller and may wrap (Phase 7D, task 1a).
          scrollPaddingBottom: `calc(var(${bottomNavHeightVar}) + ${siteNoticeHeightPx / 16}rem + 8px)`,
        },
        // While a snackbar shows (staff pages, 56 to 64 px up, one or two
        // lines), focus stops above it too.
        "html:has(.MuiSnackbar-root)": { scrollPaddingBottom: 140 },
        [`@media (max-width: ${breakpointTokens.sm - 0.05}px)`]: {
          "html:has([data-member-nav])": { [bottomNavHeightVar]: `${bottomNavHeightPx}px` },
        },
        [`@media screen and (min-width: ${breakpointTokens.sm}px)`]: {
          "html:has([data-member-nav])": { [sideNavWidthVar]: `${sideNavWidthPx.rail}px` },
        },
        [`@media screen and (min-width: ${breakpointTokens.lg}px)`]: {
          "html:has([data-member-nav])": { [sideNavWidthVar]: `${sideNavWidthPx.sidebar}px` },
        },
        "@media print": {
          html: { [bottomNavHeightVar]: "0px !important" },
          "[data-screen-only]": { display: "none !important" },
          "tr, li": { breakInside: "avoid" },
          // On a statement the footer line is at the end of every page.
          // Its table ends each page with an empty row that high.
          "html:has([data-printable]) [data-testid=site-notice]": { position: "fixed !important", bottom: 0, left: 0, right: 0 },
        },
        "@page": { margin: "14mm 12mm" },
        // Money and other figures line up in columns.
        "[data-amount], .tabular": { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
        "@media (prefers-reduced-motion: reduce)": {
          "*, *::before, *::after": { animationDuration: "0.01ms !important", transitionDuration: "0.01ms !important" },
        },
      },
    },
    // Next.js links everywhere: server components then pass only `href`
    // (a component function can't cross into client components).
    MuiButtonBase: { defaultProps: { LinkComponent: NextLink } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { minHeight: minTargetPx, minWidth: minTargetPx, paddingInline: 24, borderRadius: shapeTokens.sm, ...focusRing },
        sizeSmall: { minHeight: minTargetPx },
        sizeLarge: { minHeight: 56 },
      },
    },
    MuiFab: { styleOverrides: { root: focusRing } },
    MuiIconButton: {
      styleOverrides: { root: { minWidth: minTargetPx, minHeight: minTargetPx, ...focusRing } },
    },
    MuiLink: {
      defaultProps: { color: "secondary", underline: "always", component: NextLink },
      styleOverrides: {
        root: {
          fontWeight: 500,
          "&:focus-visible": { outline: `3px solid ${c.secondary}`, outlineOffset: 2, borderRadius: 2 },
        },
      },
    },
    MuiTextField: { defaultProps: { variant: "outlined", fullWidth: true } },
    // A two-line text box would be 46 px: every one is a 48 px target.
    MuiInputBase: { styleOverrides: { multiline: { "& textarea": { minHeight: minTargetPx } } } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { minHeight: 56, "& .MuiOutlinedInput-notchedOutline": { borderColor: c.outline } },
        input: { fontSize: "1rem" },
      },
    },
    MuiCheckbox: { styleOverrides: { root: { padding: 12, "&.Mui-focusVisible": { outline: `3px solid ${c.secondary}`, outlineOffset: -3 } } } },
    // Tabs sit in a row that clips anything drawn outside it, so their ring
    // is drawn inside, as for checkboxes and radios (Phase 7D, task 1a).
    MuiTab: { styleOverrides: { root: { "&.Mui-focusVisible, &:focus-visible": { outline: `3px solid ${c.secondary}`, outlineOffset: -3 } } } },
    MuiRadio: { styleOverrides: { root: { padding: 12, "&.Mui-focusVisible": { outline: `3px solid ${c.secondary}`, outlineOffset: -3 } } } },
    // The knob's round target is 48 px (MUI's is 38).
    MuiSwitch: {
      styleOverrides: {
        root: { width: 68, height: minTargetPx, padding: "17px 14px" },
        // Inside the round target: the switch cuts off what is around it.
        switchBase: { padding: 14, "&.Mui-focusVisible": { outline: `3px solid ${c.secondary}`, outlineOffset: -3 } },
      },
    },
    MuiListItemButton: { styleOverrides: { root: { minHeight: minTargetPx } } },
    MuiMenuItem: { styleOverrides: { root: { minHeight: minTargetPx } } },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: shapeTokens.md, borderColor: c.outlineVariant } },
    },
    MuiAlert: { styleOverrides: { root: { borderRadius: shapeTokens.md } } },
    MuiAccordionSummary: { styleOverrides: { root: { minHeight: minTargetPx, ...focusRing } } },
  },
});
