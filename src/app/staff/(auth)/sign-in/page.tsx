import type { Metadata } from "next";
import StaffSignInForm from "@/components/staff/StaffSignInForm";

export const metadata: Metadata = { title: "Staff sign-in", description: "Demo project. Staff sign-in to Stallion Crest (demo)." };

export default function StaffSignInPage() {
  return <StaffSignInForm />;
}
