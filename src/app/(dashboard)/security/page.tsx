import type { Metadata } from "next";
import SecurityPage from "@/components/security/SecurityPage";

export const metadata: Metadata = { title: "Security", description: "Demo project. Your Stallion Crest (demo) password, two-factor sign-in, devices and alerts." };

export default function Page() {
  return <SecurityPage />;
}
