import type { Metadata } from "next";
import StaffSignInForm from "@/components/staff/StaffSignInForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Staff sign-in", description: describePage("Staff sign-in to Stallion Crest.") };

export default function StaffSignInPage() {
  return <StaffSignInForm />;
}
