import type { Metadata } from "next";
import SignUpForm from "@/components/auth/SignUpForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = {
  title: "Open an account",
  description: describePage("Open a membership with made-up details only."),
};

export default function SignUpPage() {
  return <SignUpForm />;
}
