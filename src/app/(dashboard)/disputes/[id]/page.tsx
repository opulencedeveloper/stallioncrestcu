import type { Metadata } from "next";
import DisputePage from "@/components/disputes/DisputePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Dispute", description: describePage("One of your disputes.") };

export default async function Page({ params }: PageProps<"/disputes/[id]">) {
  return <DisputePage disputeId={(await params).id} />;
}
