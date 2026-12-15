import type { Metadata } from "next";
import StaffMfaSetup from "@/components/staff/StaffMfaSetup";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Staff: set up two-factor", description: describePage("Two-factor setup for Stallion Crest staff.") };

export default function StaffSetupMfaPage() {
  return <StaffMfaSetup />;
}
