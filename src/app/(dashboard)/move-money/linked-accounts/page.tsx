import type { Metadata } from "next";
import LinkedAccountsPage from "@/components/transfers/LinkedAccountsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Linked accounts", description: describePage("Your accounts at other banks.") };

export default function Page() {
  return <LinkedAccountsPage />;
}
