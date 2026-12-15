import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider, type ProviderProps } from "react-redux";
import { describe, expect, it } from "vitest";
import ActiveSessions from "@/components/security/ActiveSessions";
import { securityContent } from "@/resources/security";
import { makeStore } from "@/store/redux";

// A browser that signed out isn't in the list of sessions, but is still
// known. The button that forgets it can't depend on that list (D26).
describe("signing out and forgetting other browsers (MEM-006)", () => {
  it("the button is there whatever the list holds, also before it has loaded", () => {
    const html = renderToStaticMarkup(createElement(Provider, { store: makeStore() } as ProviderProps, createElement(ActiveSessions)));
    expect(html).toContain(securityContent.sessionsLoading);
    expect(html).toMatch(new RegExp(`<button[^>]*>${securityContent.signOutOthers}</button>`));
    expect(html).toContain(securityContent.signOutOthersHint);
  });

  it("the button, its text and the success message say that they are forgotten and count as new", () => {
    expect(securityContent.signOutOthers).toBe("Sign out and forget other browsers");
    for (const text of [securityContent.signOutOthersHint, securityContent.signedOutOthers]) {
      expect(text).toMatch(/signed out and forgotten/);
      expect(text).toMatch(/counts as new/);
    }
  });
});
