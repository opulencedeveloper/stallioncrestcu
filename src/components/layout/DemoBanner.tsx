"use client";

import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { useEffect, useRef } from "react";
import { ROUTES } from "@/constants/routes";
import { demoNoticeContent } from "@/resources/layout";
import { demoBannerHeightVar, demoBannerZIndex } from "@/theme/tokens";

// The permanent demo notice (safeguard SAFE-001, design.md §9): first in
// <body>, sticky, above every MUI layer, no close button. Its height is
// measured (it wraps on narrow phones) and published as a CSS variable so
// sticky app bars sit below it instead of under it.
export default function DemoBanner() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const publish = () =>
      document.documentElement.style.setProperty(demoBannerHeightVar, `${element.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <Box
      ref={ref}
      role="region"
      aria-label={demoNoticeContent.bannerRegionLabel}
      data-testid="demo-banner"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: demoBannerZIndex,
        minHeight: 40,
        px: 2,
        py: 0.5,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "center",
        columnGap: 1,
        bgcolor: "demoBanner.main",
        color: "demoBanner.contrastText",
        boxShadow: 3,
        textAlign: "center",
      }}
    >
      <Typography component="p" variant="button" sx={{ color: "inherit" }}>
        {demoNoticeContent.banner}
      </Typography>
      <Link
       
        href={ROUTES.ABOUT_DEMO}
        variant="button"
        sx={{
          color: "inherit",
          display: "inline-flex",
          alignItems: "center",
          minHeight: 48,
          px: 1,
          "&:focus-visible": { outlineColor: "#3D2E00" },
        }}
      >
        {demoNoticeContent.bannerLink}
      </Link>
    </Box>
  );
}
