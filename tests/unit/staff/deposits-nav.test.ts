import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import CheckDepositsNavItem from "@/components/staff/CheckDepositsNavItem";
import { staffDepositContent as t } from "@/resources/check-deposits";

// design.md §7 (Phase 5B, D66): the staff console's "Check deposits" item
// with the number waiting in words and a badge. As the 5A bell: its name is
// exactly what it shows (WCAG 2.5.3, axe label-content-name-mismatch), the
// badge holds the whole count, never "99+", and there is no badge at 0
// (axe reads a badge's text even under aria-hidden, and MUI keeps the last
// count in a fading badge).
describe("the staff Check deposits item (STAFF-005)", () => {
  const render = (waiting: number, isCurrent = false) => renderToStaticMarkup(createElement(CheckDepositsNavItem, { waiting, isCurrent }));
  const visibleText = (html: string) => {
    let rest = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
    const hidden = /<span[^>]*aria-hidden="true"[^>]*>[^<]*(?:<(?!\/?span\b)[^>]*>[^<]*)*<\/span>/;
    while (hidden.test(rest)) rest = rest.replace(hidden, "");
    return rest.replace(/<[^>]+>/g, "");
  };

  it("names the number waiting in words", () => {
    expect(t.navWaiting(0)).toBe("Check deposits, 0 waiting");
    expect(t.navWaiting(1)).toBe("Check deposits, 1 waiting");
    expect(t.navWaiting(120)).toBe("Check deposits, 120 waiting");
  });

  it("shows its name as its text, with no separate label", () => {
    for (const waiting of [0, 1, 3, 120]) {
      const html = render(waiting);
      expect(html, String(waiting)).not.toContain("aria-label=");
      expect(visibleText(html).trim(), String(waiting)).toBe(t.navWaiting(waiting));
    }
  });

  it("holds no text, hidden or not, that its name doesn't contain", () => {
    for (const waiting of [0, 1, 3, 120]) {
      const all = render(waiting).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");
      const words = t.navWaiting(waiting).replace(",", "").split(" ");
      expect(all.split(/[\s,]+/).filter(Boolean).filter((word) => !words.includes(word)), String(waiting)).toEqual([]);
    }
  });

  it("has a badge with the whole count, and none at 0", () => {
    expect(render(0)).not.toContain("MuiBadge");
    expect(render(3)).toContain("MuiBadge");
    expect(render(120)).not.toContain("99+");
    expect(render(120)).toContain(">120<");
  });

  it("marks the current page", () => {
    expect(render(2, true)).toContain('aria-current="page"');
    expect(render(2, false)).not.toContain("aria-current");
  });
});
