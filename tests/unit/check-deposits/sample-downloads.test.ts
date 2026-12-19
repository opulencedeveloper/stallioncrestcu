import { ThemeProvider } from "@mui/material/styles";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The app's buttons use Next.js's Link (theme.ts). Link prefetches its href
// in the production build, with its own query added, and the sample check
// address refuses an unknown query (400): the walkthrough saw three 400s on
// the deposit page. A file download is a plain link, as ExportLink.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { ...rest, href, "data-next-link": "" }, children as never),
}));

const { default: SampleCheckDownloads } = await import("@/components/check-deposits/SampleCheckDownloads");
const { theme } = await import("@/theme/theme");

describe("the sample check downloads (MOV-013, D63)", () => {
  const render = (amountCents: number | null) => renderToStaticMarkup(createElement(ThemeProvider, { theme }, createElement(SampleCheckDownloads, { amountCents })));

  it("are plain download links, never Next.js links that prefetch", () => {
    const html = render(12_500);
    expect(html).not.toContain("data-next-link");
    expect(html).toContain('href="/api/v1/check-deposits/sample?side=front&amp;amountCents=12500"');
    expect(html).toContain('href="/api/v1/check-deposits/sample?side=back&amp;amountCents=12500"');
    expect(html.match(/<a [^>]*download=""/g)).toHaveLength(2);
  });

  it("have no address while the amount can't be drawn", () => {
    const html = render(null);
    expect(html).not.toContain("/api/v1/check-deposits/sample");
    expect(html).not.toContain("data-next-link");
  });
});
