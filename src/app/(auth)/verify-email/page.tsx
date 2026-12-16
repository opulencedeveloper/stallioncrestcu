import type { Metadata } from "next";
import { Suspense } from "react";
import VerifyEmailForm from "@/components/auth/VerifyEmailForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Verify your email", description: describePage("Enter the code we sent to your email.") };

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailForm />
    </Suspense>
  );
}
