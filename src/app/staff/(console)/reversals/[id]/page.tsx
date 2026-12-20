import type { Metadata } from "next";
import { Suspense } from "react";
import ReversalPage from "@/components/staff/reversals/ReversalPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Reversal request", description: describePage("One request to reverse a transaction.") };

export default async function Page({ params }: PageProps<"/staff/reversals/[id]">) {
  const { id } = await params;
  return (
    <Suspense>
      <ReversalPage requestId={id} />
    </Suspense>
  );
}
