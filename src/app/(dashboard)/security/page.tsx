import type { Metadata } from "next";
import SecurityPage from "@/components/security/SecurityPage";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Security", description: describePage(`Your ${BRAND.NAME} password, two-factor sign-in, devices and alerts.`) };

export default function Page() {
  return <SecurityPage />;
}
