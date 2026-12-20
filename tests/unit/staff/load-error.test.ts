import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { staffHomeContent as t } from "@/resources/staff";

// Phase 6A task 1b: a staff page the role may not open said "Try again",
// which could never help. A refusal for the role (403) offers the way back
// to the staff console home and no retry; any other failure keeps its retry.
describe("the staff page that failed to load", () => {
  // As the page shows it: HTML escapes the apostrophe.
  const render = (status: number | null, message = "Your role doesn't allow this.") =>
    renderToStaticMarkup(createElement(StaffLoadError, { message, status, onRetry: () => undefined })).replaceAll("&#x27;", "'");

  it("for a role without the permission: the way back to the console home, and no Try again", () => {
    const html = render(403);
    expect(html).toContain(t.noPermission);
    expect(html).toContain(`href="${ROUTES.STAFF_HOME}"`);
    expect(html).toContain(t.backHome);
    expect(html).not.toContain(t.tryAgain);
    expect(html).not.toContain("<button");
  });

  it("for anything else: what went wrong and Try again", () => {
    for (const status of [500, 503, null]) {
      const html = render(status, "Something went wrong. Please try again.");
      expect(html, String(status)).toContain(t.tryAgain);
      expect(html, String(status)).not.toContain(t.noPermission);
    }
  });
});
