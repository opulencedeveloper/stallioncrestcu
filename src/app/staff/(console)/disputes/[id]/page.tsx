import type { Metadata } from "next";
import StaffDisputePage from "@/components/staff/disputes/StaffDisputePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Dispute", description: describePage("One member dispute.") };

export default async function Page({ params }: PageProps<"/staff/disputes/[id]">) {
  return <StaffDisputePage disputeId={(await params).id} />;
}
