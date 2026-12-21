"use client";

// A client component only because Emotion's keyframes() runs on the client;
// it has no state and no events, and renders on the server like the rest.
import Box from "@mui/material/Box";
import { keyframes } from "@mui/material/styles";
import {
  colorTokens as c,
  darkBandTokens as d,
  publicTokens as p,
} from "@/theme/tokens";

// The hero object of the public pages (design.md §13.7, D86): a phone drawn
// in CSS around a small picture of the app made for this page, with fixed,
// made-up data. Nothing here comes from or goes to a real account: an
// invented first name, masked numbers only, no Member number or routing
// number. It is one image for assistive technology (role="img" with a short
// text alternative), and its inside is inert: no focus, no links.
//
// Motion (design.md §13.8): a balance appears, an activity row slides in and
// the notification badge appears; one 2.4 s cycle played twice, then it
// rests on its last frame (under 5 s, WCAG 2.2.2). Transform and opacity
// only. With reduced motion everything shows at once.

const CYCLE = "2.4s";
const appear = keyframes`
  0%, 12% { opacity: 0; }
  24%, 100% { opacity: 1; }
`;
const slideIn = keyframes`
  0%, 36% { opacity: 0; transform: translateX(24px); }
  52%, 100% { opacity: 1; transform: none; }
`;
const badge = keyframes`
  0%, 60% { opacity: 0; transform: scale(0.6); }
  72%, 100% { opacity: 1; transform: none; }
`;
const play = (frames: string) => ({
  animation: `${frames} ${CYCLE} ${p.easing} 700ms 2 both`,
  "@media (prefers-reduced-motion: reduce)": { animation: "none" },
});

const ROWS = [
  {
    what: "To Morgan · Rent share",
    amount: "−$450.00",
    credit: false,
    slide: false,
  },
  { what: "Interest", amount: "+$13.47", credit: true, slide: false },
  { what: "From Riley · Dinner", amount: "+$32.50", credit: true, slide: true },
];

export default function PhoneMockup({ label }: { label: string }) {
  return (
    <Box
      role="img"
      aria-label={label}
      data-mockup=""
      sx={{ width: "min(100%, 300px)", mx: "auto" }}
    >
      <Box
        inert
        aria-hidden="true"
        sx={{
          borderRadius: "36px",
          p: "10px",
          bgcolor: d.surfaceElevatedDark,
          border: `1px solid ${d.hairlineDark}`,
          aspectRatio: "9 / 18.5",
          userSelect: "none",
        }}
      >
        <Box
          sx={{
            height: "100%",
            borderRadius: "28px",
            bgcolor: c.surface,
            color: c.onSurface,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
            fontSize: 13,
            lineHeight: 1.35,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              px: 2,
              pt: 2.5,
              pb: 1.5,
            }}
          >
            <Box sx={{ fontWeight: 600, fontSize: 15 }}>Hi, Jules</Box>
            <Box
              sx={{
                position: "relative",
                width: 28,
                height: 28,
                borderRadius: "50%",
                bgcolor: c.surfaceContainer,
              }}
            >
              <Box
                component="span"
                sx={{
                  position: "absolute",
                  top: -4,
                  right: -4,
                  minWidth: 18,
                  height: 18,
                  px: 0.5,
                  borderRadius: 9,
                  bgcolor: c.tertiary,
                  color: d.canvasDark,
                  fontSize: 11,
                  fontWeight: 700,
                  display: "grid",
                  placeItems: "center",
                  ...play(badge),
                }}
              >
                2
              </Box>
            </Box>
          </Box>
          <Box
            sx={{
              mx: 1.5,
              p: 2,
              borderRadius: "18px",
              bgcolor: c.primary,
              color: c.onPrimary,
            }}
          >
            <Box sx={{ opacity: 0.85 }}>Checking ••••4821</Box>
            <Box
              sx={{
                fontSize: 26,
                fontWeight: 600,
                letterSpacing: "-0.02em",
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
                ...play(appear),
              }}
            >
              $2,486.30
            </Box>
            <Box sx={{ opacity: 0.85, mt: 0.5 }}>Available</Box>
          </Box>
          <Box
            sx={{
              mx: 1.5,
              mt: 1,
              p: 1.5,
              borderRadius: "14px",
              bgcolor: c.surfaceContainer,
              display: "flex",
              justifyContent: "space-between",
              gap: 1,
            }}
          >
            <Box>Savings ••••7730</Box>
            <Box
              sx={{
                fontWeight: 600,
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              $8,120.55
            </Box>
          </Box>
          <Box sx={{ display: "flex", gap: 1, mx: 1.5, mt: 1.5 }}>
            {["Move", "Pay", "Deposit"].map((action) => (
              <Box
                key={action}
                sx={{
                  flex: 1,
                  textAlign: "center",
                  py: 0.75,
                  borderRadius: 9999,
                  border: `1px solid ${c.outlineVariant}`,
                  fontWeight: 600,
                }}
              >
                {action}
              </Box>
            ))}
          </Box>
          <Box sx={{ px: 2, pt: 2, pb: 1, fontWeight: 600 }}>
            Recent activity
          </Box>
          <Box sx={{ display: "flex", flexDirection: "column-reverse" }}>
            {ROWS.map((row) => (
              <Box
                key={row.what}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 1,
                  px: 2,
                  py: 1,
                  borderTop: `1px solid ${c.outlineVariant}`,
                  ...(row.slide && play(slideIn)),
                }}
              >
                <Box
                  sx={{
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "clip",
                    whiteSpace: "nowrap",
                  }}
                >
                  {row.what}
                </Box>
                <Box
                  sx={{
                    whiteSpace: "nowrap",
                    fontWeight: 600,
                    fontVariantNumeric: "tabular-nums",
                    color: row.credit ? c.success : c.onSurface,
                  }}
                >
                  {row.amount}
                </Box>
              </Box>
            ))}
          </Box>
          <Box
            sx={{
              mt: "auto",
              display: "flex",
              justifyContent: "space-around",
              px: 1,
              py: 1.5,
              borderTop: `1px solid ${c.outlineVariant}`,
              fontSize: 11,
              color: c.onSurfaceVariant,
            }}
          >
            {["Home", "Accounts", "Move money", "Cards"].map((tab, index) => (
              <Box
                key={tab}
                sx={{
                  fontWeight: index === 0 ? 700 : 500,
                  color: index === 0 ? c.primary : "inherit",
                }}
              >
                {tab}
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
