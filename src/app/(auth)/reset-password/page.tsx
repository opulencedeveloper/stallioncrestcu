import type { Metadata } from "next";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Choose a new password", description: describePage(`Choose a new ${BRAND.NAME} password.`) };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
