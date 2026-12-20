import type { Metadata } from "next";
import StaffDisputesPage from "@/components/staff/disputes/StaffDisputesPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Disputes", description: describePage("Disputes members have opened.") };

export default function Page() {
  return <StaffDisputesPage />;
}
