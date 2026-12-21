import type { Metadata } from "next";
import { Suspense } from "react";
import CashPage from "@/components/staff/cash/CashPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Cash", description: describePage("Cash deposits and withdrawals at the counter.") };

export default function Page() {
  return (
    <Suspense>
      <CashPage />
    </Suspense>
  );
}
