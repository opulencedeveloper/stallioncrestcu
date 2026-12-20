import { accountService } from "../src/lib/server/account/service";
import { cardService } from "../src/lib/server/card/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";
import { auditService } from "../src/lib/server/audit/service";
import { ledgerService } from "../src/lib/server/ledger/service";
import { MemberStatus } from "../src/lib/server/member/enum";
import { memberService } from "../src/lib/server/member/service";

// Fictional people (PROJECT_SPEC.md safeguards). Phones are in the 555-0100
// to 555-0199 range reserved for fiction.
export const PROFILES = [
  {
    firstName: "Jordan",
    lastName: "Sample",
    dateOfBirth: "1988-06-21",
    address: { line1: "12 Sample Lane", city: "Springfield", state: "IL", zip: "62701" },
    phone: "217-555-0101",
  },
  {
    firstName: "Riley",
    lastName: "Example",
    dateOfBirth: "1994-11-03",
    address: { line1: "48 Placeholder Avenue", city: "Riverton", state: "WY", zip: "82501" },
    phone: "307-555-0102",
  },
];

// The last name seeded members had before 2026-12-15. Members never see
// that word any more, so it is replaced with the name in the profile (owner's decision).
const OLD_LAST_NAME = "Demo";

// One seeded member with their accounts, in one transaction. Returns what
// happened, for the console.
export function seedMember(profile: (typeof PROFILES)[number], { email, passwordHash }: { email: string; passwordHash: string }) {
  return ledgerService.transaction(async (session) => {
    const existing = await memberService.findByEmail(email);
    // An application someone started with a seed email is not ours.
    if (existing && existing.status !== MemberStatus.Active) return "not active, left unchanged";
    const member = existing ?? (await memberService.createVerified({ ...profile, email, passwordHash }, session));
    await accountService.openSeeded(member.id, session);
    // A seeded member whose checking existed before cards gets one (D56).
    const card = (await cardService.issueIfMissing(member.id, session)) ? ", card issued" : "";
    const audit = (action: AuditAction, details?: Record<string, unknown>) =>
      auditService.record(
        { actor: { type: AuditActorType.System }, action, outcome: AuditOutcome.Success, target: { type: AuditTargetType.Member, id: member.id }, details: details ?? null },
        session,
      );
    // The id staff pages use (D68); no money, hold or lock is touched.
    const issued = existing && (await memberService.ensurePublicId(member.id, session)) ? ", staff id issued" : "";
    if (issued) await audit(AuditAction.MemberPublicIdIssued);
    if (!existing) {
      await audit(AuditAction.SeedMemberCreated);
      return "created";
    }
    if (await memberService.replaceLastName(member.id, OLD_LAST_NAME, profile.lastName, session)) {
      await audit(AuditAction.SeedMemberLastNameCorrected, { field: "lastName" });
      return `already present, last name corrected${card}${issued}`;
    }
    return `already present, profile left unchanged${card}${issued}`;
  });
}
