import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Reset your password", description: "Demo project. Reset your Stallion Crest (demo) password." };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
