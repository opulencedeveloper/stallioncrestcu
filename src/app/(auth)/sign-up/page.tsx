import type { Metadata } from "next";
import SignUpForm from "@/components/auth/SignUpForm";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = {
  title: "Open an account",
  description: describePage(`Open a ${BRAND.NAME} membership online.`),
};

export default function SignUpPage() {
  return <SignUpForm />;
}
