import type { Metadata } from "next";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Reset your password", description: describePage(`Reset your ${BRAND.NAME} password.`) };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
