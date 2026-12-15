import type { Metadata } from "next";
import AccountsPage from "@/components/accounts/AccountsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Accounts", description: describePage("Your Stallion Crest accounts and balances.") };

export default function Page() {
  return <AccountsPage />;
}
