import type { Metadata } from "next";
import AccountsPage from "@/components/accounts/AccountsPage";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Accounts", description: describePage(`Your ${BRAND.NAME} accounts and balances.`) };

export default function Page() {
  return <AccountsPage />;
}
