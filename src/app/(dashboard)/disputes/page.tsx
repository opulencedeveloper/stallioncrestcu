import type { Metadata } from "next";
import DisputesPage from "@/components/disputes/DisputesPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Your disputes", description: describePage("Transactions you've disputed and what was decided.") };

export default function Page() {
  return <DisputesPage />;
}
