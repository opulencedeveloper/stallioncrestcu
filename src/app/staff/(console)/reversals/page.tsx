import type { Metadata } from "next";
import { Suspense } from "react";
import ReversalsPage from "@/components/staff/reversals/ReversalsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Reversals", description: describePage("Requests to reverse a posted transaction.") };

export default function Page() {
  return (
    <Suspense>
      <ReversalsPage />
    </Suspense>
  );
}
