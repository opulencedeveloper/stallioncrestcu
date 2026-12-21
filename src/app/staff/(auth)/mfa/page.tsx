import type { Metadata } from "next";
import { Suspense } from "react";
import MfaForm from "@/components/auth/MfaForm";
import { AuthRealm } from "@/utils/enum";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Staff: enter your code", description: describePage(`Two-factor staff sign-in to ${BRAND.NAME}.`) };

export default function StaffMfaPage() {
  return (
    <Suspense>
      <MfaForm realm={AuthRealm.Staff} />
    </Suspense>
  );
}
