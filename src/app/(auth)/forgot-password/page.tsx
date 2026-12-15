import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Reset your password", description: describePage("Reset your Stallion Crest password.") };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
