import type { Metadata } from "next";
import StaffMfaSetup from "@/components/staff/StaffMfaSetup";

export const metadata: Metadata = { title: "Staff: set up two-factor", description: "Demo project. Two-factor setup for Stallion Crest (demo) staff." };

export default function StaffSetupMfaPage() {
  return <StaffMfaSetup />;
}
