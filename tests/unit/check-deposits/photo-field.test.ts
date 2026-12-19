import { ThemeProvider } from "@mui/material/styles";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PhotoField from "@/components/check-deposits/PhotoField";
import { theme } from "@/theme/theme";
import { CheckImageSide } from "@/utils/enum";

// design.md, Phase 5B: one side of the check. The file input takes the
// focus and carries the name; the label around it is only what is pressed,
// never a second control (axe nested-interactive: no role="button" around a
// focusable input), and the input is hidden to 1 px, not stretched over the
// label (sx width: 1 means 100% in MUI).
describe("the check photo field (MOV-013)", () => {
  const render = () =>
    renderToStaticMarkup(
      createElement(ThemeProvider, { theme }, createElement(PhotoField, { side: CheckImageSide.Front, preview: undefined, hasImage: false, error: undefined, isUploading: false, isDisabled: false, onChoose: () => undefined })),
    );

  it("has one control: the file input, with its name", () => {
    const html = render();
    const label = /<label[^>]*data-testid="front-choose"[^>]*>/.exec(html)?.[0] ?? "";
    expect(label).not.toBe("");
    expect(label).not.toContain('role="button"');
    expect(html).toMatch(/<input[^>]*type="file"[^>]*aria-label="Front of the check: Choose a file"/);
  });

  it("hides the input to 1 px", () => {
    const html = render();
    expect(html).toMatch(/width:1px/);
    expect(html).toMatch(/height:1px/);
    expect(html).not.toMatch(/width:100%;height:100%/);
  });
});
