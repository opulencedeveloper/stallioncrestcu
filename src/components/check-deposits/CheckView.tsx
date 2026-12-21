"use client";

import ZoomInRounded from "@mui/icons-material/ZoomInRounded";
import ZoomOutRounded from "@mui/icons-material/ZoomOutRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import CheckDrawing from "@/components/check-deposits/CheckDrawing";
import CheckText from "@/components/check-deposits/CheckText";
import { drawnCheckContent as t } from "@/resources/check-deposits";
import { CheckDrawingProps, DrawnCheck } from "@/types/check-deposit";
import { CheckSide } from "@/utils/enum";

const ZOOMS = [1, 1.5, 2, 3];

// One side, with Zoom in and Zoom out around a region that scrolls and takes
// the keyboard focus.
function ZoomableSide({ check, side, label }: CheckDrawingProps) {
  const [zoom, setZoom] = useState(0);
  return (
    <Stack spacing={1} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Typography component="h3" sx={{ fontWeight: 600, mr: "auto" }}>{label}</Typography>
        <Button size="small" startIcon={<ZoomOutRounded />} onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label={`${t.zoomOut}: ${label}`}>{t.zoomOut}</Button>
        <Button size="small" startIcon={<ZoomInRounded />} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label={`${t.zoomIn}: ${label}`}>{t.zoomIn}</Button>
      </Stack>
      <Box
        role="region"
        tabIndex={0}
        aria-label={t.region(label)}
        data-testid={`check-region-${side}`}
        sx={{ overflow: "auto", maxHeight: 420, border: 1, borderColor: "outlineVariant", borderRadius: 1, "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
      >
        <Box sx={{ width: `${ZOOMS[zoom] * 100}%` }}>
          <CheckDrawing check={check} side={side} label={label} />
        </Box>
      </Box>
    </Stack>
  );
}

// A check as the member and the reviewer both see it (D101).
export default function CheckView({ check }: { check: DrawnCheck }) {
  return (
    <Stack spacing={1} data-testid="drawn-check">
      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        {Object.values(CheckSide).map((side) => (
          <ZoomableSide key={side} check={check} side={side} label={t.sides[side]} />
        ))}
      </Stack>
      <CheckText check={check} />
    </Stack>
  );
}
