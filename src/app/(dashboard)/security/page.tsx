import type { Metadata } from "next";
import SecurityPage from "@/components/security/SecurityPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Security", description: describePage("Your Stallion Crest password, two-factor sign-in, devices and alerts.") };

export default function Page() {
  return <SecurityPage />;
}
