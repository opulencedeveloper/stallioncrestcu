import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import StaffHolds from "@/components/accounts/StaffHolds";
import MemberStatusChip from "@/components/staff/members/MemberStatusChip";
import { STAFF_MEMBER_API } from "@/components/staff/members/api";
import { accountWords, endsWithTransfer, holdKindWords, holdUntilWords } from "@/components/staff/members/staff-member-helpers";
import { ROUTES } from "@/constants/routes";
import { HoldReason, HoldReleaseReason as ServerReleaseReason, StaffHoldReason as ServerHoldReason } from "@/lib/server/hold/enum";
import { holdPlacedText, STAFF_HOLD_REASON_TEXT } from "@/lib/server/hold/constant";
import { MemberDeleteReason as ServerDelete, MemberLockReason as ServerLock, MemberRevokeReason as ServerRevoke, MemberStatus as ServerStatus, MemberUnlockReason as ServerUnlock } from "@/lib/server/member/enum";
import { staffHoldReasonText } from "@/resources/accounts";
import { memberStatusNames, placeHoldContent, staffMemberContent as t, staffMemberSearchContent } from "@/resources/staff-members";
import { AccountType, HoldKind, HoldReleaseReason, MemberDeleteReason, MemberLockReason, MemberRevokeReason, MemberStatus, MemberUnlockReason, StaffHoldReason } from "@/utils/enum";

const sorted = (values: object) => Object.values(values).sort();
const text = (html: string) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

// design.md §7, "Staff console: members, holds and locks (Phase 6A)".
describe("the staff member screens (STAFF-002, STAFF-003, STAFF-004, STAFF-007)", () => {
  it("mirrors the server's enums exactly", () => {
    expect(sorted(MemberStatus)).toEqual(sorted(ServerStatus));
    expect(sorted(HoldKind)).toEqual(sorted(HoldReason));
    expect(sorted(StaffHoldReason)).toEqual(sorted(ServerHoldReason));
    expect(sorted(HoldReleaseReason)).toEqual(sorted(ServerReleaseReason));
    expect(sorted(MemberLockReason)).toEqual(sorted(ServerLock));
    expect(sorted(MemberUnlockReason)).toEqual(sorted(ServerUnlock));
    expect(sorted(MemberRevokeReason)).toEqual(sorted(ServerRevoke));
    expect(sorted(MemberDeleteReason)).toEqual(sorted(ServerDelete));
  });

  it("tells the member the same reason words as the server's notification and email (D69)", () => {
    expect(staffHoldReasonText).toEqual(STAFF_HOLD_REASON_TEXT);
    expect(holdPlacedText("$300.00", "checking ••••1234", ServerHoldReason.AccountReview, "Until it's released.")).toBe("$300.00 of your checking ••••1234 is on hold: we're reviewing your account. Until it's released.");
    expect(holdPlacedText("$300.00", "checking ••••1234", ServerHoldReason.Other, "Until it's released.")).toBe("$300.00 of your checking ••••1234 is on hold. Until it's released.");
  });

  it("says exactly what each action does, in design.md's words", () => {
    const design = readFileSync("docs/design.md", "utf8");
    const sentences = [
      t.releaseBody("$300.00", "checking ••••1234"),
      t.lockBody("Avery Sample"),
      t.unlockBody("Avery Sample"),
      t.revokeBody("Avery Sample"),
      t.deleteBody("Avery Sample"),
      placeHoldContent.confirmBody("$300.00", "checking ••••1234", placeHoldContent.untilReleased, "$1,000.00", "$700.00", staffHoldReasonText[StaffHoldReason.AccountReview]),
      staffMemberSearchContent.field,
      staffMemberSearchContent.helper,
      staffMemberSearchContent.none,
      staffMemberSearchContent.memberNumber("K7QF-2MXP"),
      staffMemberSearchContent.joined("Dec 15, 2026"),
      placeHoldContent.upTo("$700.00"),
    ];
    for (const sentence of sentences) expect(design, sentence).toContain(sentence);
    // The early release names the collection day with its year.
    expect(t.releaseEarlyBody("$925.00", "Thursday, March 11, 2027")).toBe("Release the check deposit hold of $925.00 early. The money is available at once; the check is still collected on Thursday, March 11, 2027.");
    expect(accountWords({ type: AccountType.Checking, maskedNumber: "••••1234" })).toBe("checking ••••1234");
  });

  it("names every kind of hold, and only staff and check-deposit holds can be released", () => {
    expect(holdKindWords({ kind: HoldKind.Staff, fromOtherBank: false })).toBe("Staff hold");
    expect(holdKindWords({ kind: HoldKind.CheckDeposit, fromOtherBank: false })).toBe("Check deposit");
    expect(holdKindWords({ kind: HoldKind.AchPending, fromOtherBank: false })).toBe("Transfer to another bank");
    expect(holdKindWords({ kind: HoldKind.AchPending, fromOtherBank: true })).toBe("Transfer from another bank");
    expect(holdKindWords({ kind: HoldKind.BillpayPending, fromOtherBank: false })).toBe("Bill payment");
    expect(Object.values(HoldKind).filter((kind) => !endsWithTransfer({ kind }))).toEqual([HoldKind.CheckDeposit, HoldKind.Staff]);
    expect(holdUntilWords(null)).toBe("Until it's released");
    expect(holdUntilWords("2027-03-10")).toBe("Until Wednesday, March 10, 2027");
  });

  it("shows a member's status in words, with a lock icon when locked", () => {
    for (const status of Object.values(MemberStatus)) {
      const html = renderToStaticMarkup(createElement(MemberStatusChip, { status }));
      expect(text(html)).toBe(memberStatusNames[status]);
      expect(html.includes("<svg"), status).toBe(status === MemberStatus.Locked);
    }
    expect(memberStatusNames).toEqual({ active: "Active", locked: "Locked", pending_verification: "Waiting for email verification", closed: "Closed" });
  });

  it("shows the member a staff hold's amount, reason and date, never the note or who placed it", () => {
    const html = renderToStaticMarkup(
      createElement(StaffHolds, {
        holds: [
          { amountCents: 300_00, reason: StaffHoldReason.AccountReview, releaseOn: null },
          { amountCents: 25_00, reason: StaffHoldReason.Other, releaseOn: "2027-03-10" },
        ],
      }),
    );
    expect(text(html)).toBe("Holds $300.00 · Held by Tavren Holt We're reviewing your account. Until it's released $25.00 · Held by Tavren Holt Held by Tavren Holt. Until Wednesday, March 10, 2027");
    expect(renderToStaticMarkup(createElement(StaffHolds, { holds: [] }))).toBe("");
  });

  it("builds every staff address from the public ids, encoded", () => {
    expect(ROUTES.STAFF_MEMBER_SEARCH("Sample Av")).toBe("/staff/members?q=Sample+Av");
    expect(ROUTES.STAFF_MEMBER_SEARCH("")).toBe("/staff/members");
    expect(ROUTES.STAFF_PLACE_HOLD("m1", "a1")).toBe("/staff/members/m1/holds/new?account=a1");
    expect(ROUTES.STAFF_MEMBER_STATEMENT("m/1", "a1", "2026-11")).toBe("/staff/members/m%2F1/accounts/a1/statements/2026-11");
    expect(STAFF_MEMBER_API.SEARCH("a@b.example", "next")).toBe("/staff/members?q=a%40b.example&cursor=next");
    expect(STAFF_MEMBER_API.RELEASE("m1", "h1")).toBe("/staff/members/m1/holds/h1/release");
    expect(STAFF_MEMBER_API.REVOKE_SESSIONS("m1")).toBe("/staff/members/m1/sessions/revoke");
    // Every staff address starts with /staff/, so a 401 refreshes the staff session.
    for (const url of [STAFF_MEMBER_API.DETAIL("m"), STAFF_MEMBER_API.TRANSACTIONS("m", "a"), STAFF_MEMBER_API.HOLDS("m"), STAFF_MEMBER_API.LOCK("m"), STAFF_MEMBER_API.UNLOCK("m")]) expect(url.startsWith("/staff/")).toBe(true);
  });
});
