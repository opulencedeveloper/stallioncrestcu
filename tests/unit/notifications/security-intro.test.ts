import { describe, expect, it } from "vitest";
import { securityContent } from "@/resources/security";

// D55: the Security page lists only its own security events; money alerts
// (returned or failed transfers and payments, skipped schedule dates) are
// in the notification center. Its intro said "and transfers that didn't
// work" after that changed in Phase 5A (found at the owner's 5A review).
describe("the Security page's alerts intro (MEM-008, D55)", () => {
  it("promises only security events, and says where the rest is", () => {
    expect(securityContent.alertsIntro).not.toMatch(/transfer|payment|schedule/i);
    expect(securityContent.alertsIntro).toMatch(/Notifications/);
  });
});
