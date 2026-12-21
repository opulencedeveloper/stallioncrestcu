import type { Metadata } from "next";
import SignUpForm from "@/components/auth/SignUpForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = {
  title: "Open an account",
  description: describePage("Open a Stallion Crest membership online."),
};

export default function SignUpPage() {
  return <SignUpForm />;
}
