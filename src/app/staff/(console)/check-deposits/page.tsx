import type { Metadata } from "next";
import StaffCheckDepositsPage from "@/components/staff/check-deposits/StaffCheckDepositsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Check deposits", description: describePage("Check deposits waiting for review.") };

export default function Page() {
  return <StaffCheckDepositsPage />;
}
