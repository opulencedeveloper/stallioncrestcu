import type { Metadata } from "next";
import CheckDepositsPage from "@/components/check-deposits/CheckDepositsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Check deposits", description: describePage("Every check you deposited and where it is.") };

export default function Page() {
  return <CheckDepositsPage />;
}
