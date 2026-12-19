import { expect, type Page } from "@playwright/test";
import { settle } from "./support";

// The notification center (D55), reached by the bell: in the top bar on a
// phone, in the sidebar on a desktop.
export const bell = (page: Page) => page.getByTestId("notification-bell").filter({ visible: true });

// The list, newest first.
export async function openNotifications(page: Page) {
  await bell(page).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByTestId("notification-list").or(page.getByTestId("notifications-empty"))).toBeVisible();
  await settle(page);
  return page.getByTestId("notification-item");
}

// The newest notification of a kind, opened. Its own page holds the title,
// the text and the link to what it is about. Since Phase 5A the Security
// page lists only security events; money alerts are here (D55).
export async function openNewest(page: Page, kind: string) {
  const items = await openNotifications(page);
  await items.and(page.locator(`[data-kind="${kind}"]`)).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/notifications\/[^/]+$/);
  await expect(page.getByTestId("notification-body")).toBeVisible();
  await settle(page);
  return { title: page.getByTestId("notification-title"), body: page.getByTestId("notification-body"), link: page.getByTestId("notification-link") };
}
