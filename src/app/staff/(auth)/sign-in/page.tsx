import type { Metadata } from "next";
import StaffSignInForm from "@/components/staff/StaffSignInForm";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Staff sign-in", description: describePage(`Staff sign-in to ${BRAND.NAME}.`) };

export default function StaffSignInPage() {
  return <StaffSignInForm />;
}
