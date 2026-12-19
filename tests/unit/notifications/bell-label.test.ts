import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import NotificationBell from "@/components/notifications/NotificationBell";
import { notificationsContent as t } from "@/resources/notifications";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

// D55 and design.md §7: the bell's accessible name is the unread count in
// words, "3 unread notifications". A name must also contain the text the
// bell shows (WCAG 2.5.3, axe label-content-name-mismatch), so speech users
// can say what they see: the desktop bell shows its name as its text.
describe("the bell's accessible name (NOTIF-001)", () => {
  it("is the unread count in words", () => {
    expect(t.bell(0)).toBe("No unread notifications");
    expect(t.bell(1)).toBe("1 unread notification");
    expect(t.bell(3)).toBe("3 unread notifications");
    expect(t.bell(120)).toBe("120 unread notifications");
  });

  // What is read and seen: no styles, nothing hidden from assistive technology.
  const text = (html: string) => {
    let rest = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
    const hidden = /<span[^>]*aria-hidden="true"[^>]*>[^<]*(?:<(?!\/?span\b)[^>]*>[^<]*)*<\/span>/;
    while (hidden.test(rest)) rest = rest.replace(hidden, "");
    return rest.replace(/<[^>]+>/g, "");
  };

  it("on desktop the bell shows its name as its text, so the two always match", () => {
    for (const count of [0, 1, 3, 120]) {
      const html = renderToStaticMarkup(createElement(NotificationBell, { count, wide: true }));
      expect(html, String(count)).not.toContain("aria-label=");
      expect(text(html).trim(), String(count)).toBe(t.bell(count));
    }
  });

  it("in the top bar the icon button carries the name and shows no text", () => {
    for (const count of [0, 1, 3]) {
      const html = renderToStaticMarkup(createElement(NotificationBell, { count }));
      expect(html).toContain(`aria-label="${t.bell(count)}"`);
      expect(text(html).trim()).toBe("");
    }
  });

  // axe reads the badge's text even under aria-hidden: at 0 a hidden "0"
  // didn't match "No unread notifications" (5A walkthrough, all read).
  it("holds no text, hidden or not, that its name doesn't contain", () => {
    for (const wide of [false, true]) {
      for (const count of [0, 1, 3, 120]) {
        const html = renderToStaticMarkup(createElement(NotificationBell, { count, wide }));
        const all = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");
        const words = all.split(/\s+/).filter(Boolean);
        expect(words.filter((word) => !t.bell(count).split(" ").includes(word)), `${wide ? "wide" : "top bar"} ${count}`).toEqual([]);
      }
    }
  });

  // MUI keeps the last count inside a badge while it fades out, so a badge
  // at 0 can still hold "2". With nothing unread there is no badge at all.
  it("has no badge when nothing is unread", () => {
    for (const wide of [false, true]) {
      expect(renderToStaticMarkup(createElement(NotificationBell, { count: 0, wide }))).not.toContain("MuiBadge");
      expect(renderToStaticMarkup(createElement(NotificationBell, { count: 2, wide }))).toContain("MuiBadge");
    }
  });
});
