import { accountService } from "../src/lib/server/account/service";
import { cardRules } from "../src/lib/server/card/rules";
import { cardService } from "../src/lib/server/card/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../src/lib/server/audit/enum";
import { auditService } from "../src/lib/server/audit/service";
import { ledgerService } from "../src/lib/server/ledger/service";
import { Citizenship, Eligibility, EmploymentStatus, MemberStatus } from "../src/lib/server/member/enum";
import config from "../src/lib/server/config";
import { memberService } from "../src/lib/server/member/service";

// Fictional people (PROJECT_SPEC.md safeguards). Phones are in the 555-0100
// to 555-0199 range reserved for fiction, and the identity numbers from a
// range no agency issues (src/utils/ssn.ts).
export const PROFILES = [
  {
    firstName: "Jordan",
    lastName: "Avila",
    dateOfBirth: "1988-06-21",
    address: { line1: "12 Linden Lane", city: "Springfield", state: "IL", zip: "62701" },
    phone: "217-555-0101",
    identity: { ssn: "912241041", citizenship: Citizenship.UsCitizen, employmentStatus: EmploymentStatus.Employed, occupation: "Teacher", eligibility: Eligibility.Community, acceptTerms: true, acceptElectronicDocuments: true },
  },
  {
    firstName: "Riley",
    lastName: "Okafor",
    dateOfBirth: "1994-11-03",
    address: { line1: "48 Juniper Avenue", city: "Riverton", state: "WY", zip: "82501" },
    phone: "307-555-0102",
    identity: { ssn: "912241042", citizenship: Citizenship.PermanentResident, employmentStatus: EmploymentStatus.SelfEmployed, occupation: "Carpenter", eligibility: Eligibility.Family, acceptTerms: true, acceptElectronicDocuments: true },
  },
];

// The last name seeded members had before 2026-12-15. Members never see
// that word any more, so it is replaced with the name in the profile (owner's decision).
const OLD_LAST_NAME = "Demo";

// The last name and street address the profiles had before 2026-12-21, by
// profile. Nothing users see may call a person or a place a sample, an
// example or a placeholder (owner, 2026-12-21): a member still holding one
// gets the profile's, and their cards the new name, once.
const OLD_PROFILES = [
  { lastName: "Sample", line1: "12 Sample Lane" },
  { lastName: "Example", line1: "48 Placeholder Avenue" },
];
const FIELD_WORDS: Record<string, string> = { lastName: "name", "address.line1": "street address", nameOnCard: "card name" };
const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);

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
    // A seeded member from before Phase 7B gets the application's details,
    // only when they have none (D98). No money is touched.
    const completed = (await memberService.addIdentity(member.id, profile.identity, session)) === null ? ", details added" : "";
    if (completed) await audit(AuditAction.MemberDetailsAdded);
    if (await memberService.replaceLastName(member.id, OLD_LAST_NAME, profile.lastName, session)) {
      await audit(AuditAction.SeedMemberLastNameCorrected, { field: "lastName" });
      return `already present, last name corrected${card}${issued}${completed}`;
    }
    const old = OLD_PROFILES[PROFILES.indexOf(profile)];
    const fields: string[] = [];
    if (old) {
      if (await memberService.replaceLastName(member.id, old.lastName, profile.lastName, session)) fields.push("lastName");
      if (await memberService.replaceAddressLine1(member.id, old.line1, profile.address.line1, session)) fields.push("address.line1");
      const cardName = (last: string) => cardRules.nameOnCard(profile.firstName, last, config.cards.maxNameLength);
      if (await cardService.replaceNameOnCard(member.id, cardName(old.lastName), cardName(profile.lastName), session)) fields.push("nameOnCard");
    }
    if (fields.length) {
      await audit(AuditAction.SeedMemberProfileCorrected, { fields });
      return `already present, ${listed(fields.map((field) => FIELD_WORDS[field]))} corrected${card}${issued}${completed}`;
    }
    return `already present, profile left unchanged${card}${issued}${completed}`;
  });
}
