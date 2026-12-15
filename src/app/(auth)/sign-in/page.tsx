import type { Metadata } from "next";
import { Suspense } from "react";
import SignInForm from "@/components/auth/SignInForm";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Sign in", description: describePage("Sign in to Stallion Crest.") };

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
