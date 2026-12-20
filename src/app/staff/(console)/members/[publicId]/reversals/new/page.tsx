import type { Metadata } from "next";
import { Suspense } from "react";
import ReverseTransactionPage from "@/components/staff/reversals/ReverseTransactionPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Reverse transaction", description: describePage("Reverse a posted transaction.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/reversals/new">) {
  const { publicId } = await params;
  return (
    <Suspense>
      <ReverseTransactionPage memberId={publicId} />
    </Suspense>
  );
}
