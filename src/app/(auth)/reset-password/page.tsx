import type { Metadata } from "next";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = { title: "Choose a new password", description: "Demo project. Choose a new Stallion Crest (demo) password." };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
