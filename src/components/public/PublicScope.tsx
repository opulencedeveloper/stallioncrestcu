import Box from "@mui/material/Box";
import GlobalStyles from "@mui/material/GlobalStyles";
import type { ReactNode } from "react";
import { colorTokens as c, publicTokens as p } from "@/theme/tokens";
import { riseKeyframes } from "./styles";

// The public look, scoped (design.md §13.5, D82): component overrides by
// nested selectors, used only by the (landing), (auth) and staff (auth)
// layouts. The root theme, the member app and the staff console don't
// change. "auth" also restyles the forms: labels above the fields, 56 px
// fields with 12 px corners and the 3:1 outline (R4), pill buttons. Fields
// and labels never move (the owner's motion note keeps auth forms still).
const authForms = {
  "& .MuiFormControl-root > .MuiInputLabel-root": {
    position: "static",
    transform: "none",
    transition: "none",
    maxWidth: "none",
    whiteSpace: "normal",
    mb: 1,
    fontSize: "1rem",
    fontWeight: 500,
    color: c.onSurface,
    "&.Mui-error": { color: c.error },
  },
  "& .MuiOutlinedInput-root": {
    minHeight: 56,
    borderRadius: `${p.inputRadiusPx}px`,
    "& .MuiOutlinedInput-notchedOutline": { top: 0, borderColor: c.outline },
    "& .MuiOutlinedInput-notchedOutline legend": { display: "none" },
    "&.Mui-error .MuiOutlinedInput-notchedOutline": { borderColor: c.error },
  },
  // The placeholder stays visible now that the label never sits inside.
  "& .MuiInputBase-input::placeholder": {
    opacity: "1 !important",
    color: c.onSurfaceVariant,
  },
  // 32 px as everywhere; with enlarged text the longest word still fits.
  "& h1": { fontSize: "min(2rem, 14vw)", overflowWrap: "break-word" },
  "& .MuiButton-root": { borderRadius: 9999, minHeight: 48 },
  "& .MuiButton-sizeLarge": { minHeight: 56 },
} as const;

export default function PublicScope({
  variant = "site",
  children,
}: {
  variant?: "site" | "auth";
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        ...(variant === "auth" && authForms),
      }}
    >
      <GlobalStyles
        styles={{
          ...riseKeyframes,
          // 72 px as everywhere, growing with enlarged text as the public
          // header does, so a focused link never stops under it.
          "html:has([data-band])": { scrollPaddingTop: "4.5rem" },
        }}
      />
      {children}
    </Box>
  );
}
