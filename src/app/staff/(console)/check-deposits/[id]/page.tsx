import type { Metadata } from "next";
import StaffCheckDepositPage from "@/components/staff/check-deposits/StaffCheckDepositPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Check deposit review", description: describePage("Review one check deposit.") };

export default async function Page({ params }: PageProps<"/staff/check-deposits/[id]">) {
  return <StaffCheckDepositPage depositId={(await params).id} />;
}
