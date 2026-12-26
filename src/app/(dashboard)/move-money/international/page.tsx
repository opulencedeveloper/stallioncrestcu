import type { Metadata } from "next";
import { Suspense } from "react";
import InternationalTransferPage from "@/components/transfers/InternationalTransferPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Send money abroad", description: describePage("To a bank account in another country, by IBAN or account number.") };

export default function Page() {
  return (
    <Suspense>
      <InternationalTransferPage />
    </Suspense>
  );
}
