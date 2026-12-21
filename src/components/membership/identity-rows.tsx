import MaskedSsn from "@/components/membership/MaskedSsn";
import { citizenshipNames, eligibilityNames, employmentNames, identityContent as t } from "@/resources/membership";
import { DetailRow, MemberIdentity } from "@/types/member";
import { StaffMember } from "@/types/staff";

// The identity answers as rows, for the review, the member and staff.
export const numberRows = ({ ssnLast4, citizenship }: Pick<MemberIdentity, "ssnLast4" | "citizenship">): DetailRow[] => [
  { label: t.ssn, value: <MaskedSsn last4={ssnLast4} /> },
  { label: t.citizenship, value: citizenshipNames[citizenship] },
];

export const workRows = ({ employmentStatus, occupation, eligibility }: Omit<MemberIdentity, "ssnLast4" | "citizenship">): DetailRow[] => [
  { label: t.employmentStatus, value: employmentNames[employmentStatus] },
  ...(occupation ? [{ label: t.occupation, value: occupation }] : []),
  { label: t.eligibility, value: eligibilityNames[eligibility] },
];

// Null when a member from before Phase 7B hasn't finished their details.
export function staffIdentityRows({ ssnLast4, citizenship, employmentStatus, occupation, eligibility }: StaffMember["member"]): DetailRow[] | null {
  if (!ssnLast4 || !citizenship || !employmentStatus || !eligibility) return null;
  return [...numberRows({ ssnLast4, citizenship }), ...workRows({ employmentStatus, occupation, eligibility })];
}
