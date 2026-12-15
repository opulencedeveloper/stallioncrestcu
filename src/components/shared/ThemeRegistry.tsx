"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { theme } from "@/theme/theme";
import { ThemeRegistryProps } from "@/types/shared";

// MUI with Emotion. The per-request CSP nonce (from src/proxy.ts) goes on
// every <style> tag Emotion writes, on the server and in the browser, so
// styles load under `style-src 'nonce-…'` without 'unsafe-inline'.
export default function ThemeRegistry({ nonce, children }: ThemeRegistryProps) {
  return (
    <AppRouterCacheProvider options={{ key: "mui", nonce }}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}
