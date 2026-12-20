import type { Metadata } from "next";
import { Suspense } from "react";
import DisputeTransactionPage from "@/components/disputes/DisputeTransactionPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Dispute a transaction", description: describePage("Tell us what's wrong with a transaction.") };

export default async function Page({ params }: PageProps<"/accounts/[id]/dispute">) {
  const { id } = await params;
  return (
    <Suspense>
      <DisputeTransactionPage accountId={id} />
    </Suspense>
  );
}
