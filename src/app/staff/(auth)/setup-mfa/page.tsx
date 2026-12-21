import type { Metadata } from "next";
import StaffMfaSetup from "@/components/staff/StaffMfaSetup";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Staff: set up two-factor", description: describePage(`Two-factor setup for ${BRAND.NAME} staff.`) };

export default function StaffSetupMfaPage() {
  return <StaffMfaSetup />;
}
