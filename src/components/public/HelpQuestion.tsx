"use client";

import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { type MouseEvent, useRef } from "react";
import { colorTokens as c, publicTokens as p } from "@/theme/tokens";

const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// One question on the Help page (design.md §13.8, D87): a native
// <details>, so it opens and closes by mouse and keyboard, and without
// JavaScript too. With the script the answer fades and rises in (200 ms)
// and fades out (150 ms) before it closes; transform and opacity only, the
// height changes at once. With reduced motion nothing moves.
export default function HelpQuestion({
  question,
  answer,
}: {
  question: string;
  answer: string;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const closing = useRef(false);

  const toggle = (event: MouseEvent<HTMLElement>) => {
    const element = details.current;
    const content = body.current;
    if (!element || !content || reduced()) return;
    event.preventDefault();
    if (closing.current) return;
    if (!element.open) {
      element.open = true;
      content.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 200, easing: p.easing },
      );
      return;
    }
    closing.current = true;
    const fade = content.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 150,
      easing: p.easing,
    });
    fade.onfinish = fade.oncancel = () => {
      element.open = false;
      closing.current = false;
    };
  };

  return (
    <Box
      component="details"
      ref={details}
      sx={{
        borderBottom: `1px solid ${c.outlineVariant}`,
        "&[open] .help-chevron": { transform: "rotate(180deg)" },
      }}
    >
      <Box
        component="summary"
        onClick={toggle}
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 2,
          minHeight: 64,
          py: 1.5,
          cursor: "pointer",
          listStyle: "none",
          "&::-webkit-details-marker": { display: "none" },
          fontSize: "1.125rem",
          fontWeight: 600,
          borderRadius: 1,
          "&:focus-visible": {
            outline: `3px solid ${c.secondary}`,
            outlineOffset: 2,
          },
        }}
      >
        <span>{question}</span>
        <ExpandMoreRounded
          className="help-chevron"
          aria-hidden="true"
          sx={{
            flex: "none",
            transition: `transform 200ms ${p.easing}`,
            "@media (prefers-reduced-motion: reduce)": { transition: "none" },
          }}
        />
      </Box>
      <Box ref={body} sx={{ pb: 3, pr: { sm: 6 } }}>
        <Typography
          sx={{
            fontSize: "1.0625rem",
            lineHeight: 1.6,
            color: c.onSurfaceVariant,
          }}
        >
          {answer}
        </Typography>
      </Box>
    </Box>
  );
}
