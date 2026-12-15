import type { Metadata } from "next";
import SignUpForm from "@/components/auth/SignUpForm";

export const metadata: Metadata = {
  title: "Open an account",
  description: "Demo project. Open a demo membership with fake details only.",
};

export default function SignUpPage() {
  return <SignUpForm />;
}
