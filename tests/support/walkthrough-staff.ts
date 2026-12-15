import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { StaffRole } from "@/lib/server/staff/enum";

export interface WalkthroughStaff {
  role: StaffRole;
  name: string;
  email: string;
  password: string;
}

// Creates one staff account per role in the (just reset) walkthrough
// database, with passwords made up for this run only. Returned as JSON for
// WALKTHROUGH_STAFF, which the 1B walkthrough reads; never printed.
export function createWalkthroughStaff(): string {
  const people: WalkthroughStaff[] = [
    { role: StaffRole.Teller, name: "Terry Walkthrough" },
    { role: StaffRole.Support, name: "Sam Walkthrough" },
    { role: StaffRole.ComplianceAdmin, name: "Alex Walkthrough" },
  ].map((person) => ({ ...person, email: `${person.role}.walkthrough@example.com`, password: `${randomUUID()}` }));
  const json = JSON.stringify(people);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-staff"], { stdio: "inherit", env: { ...process.env, WALKTHROUGH_STAFF: json } });
  return json;
}
