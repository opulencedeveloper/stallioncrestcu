import type { Metadata } from "next";
import { Suspense } from "react";
import MfaForm from "@/components/auth/MfaForm";
import { AuthRealm } from "@/utils/enum";

export const metadata: Metadata = { title: "Staff: enter your code", description: "Demo project. Two-factor staff sign-in to Stallion Crest (demo)." };

export default function StaffMfaPage() {
  return (
    <Suspense>
      <MfaForm realm={AuthRealm.Staff} />
    </Suspense>
  );
}
