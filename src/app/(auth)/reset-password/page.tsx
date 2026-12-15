import type { Metadata } from "next";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Choose a new password", description: describePage("Choose a new Stallion Crest password.") };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
