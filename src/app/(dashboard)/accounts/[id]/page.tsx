import type { Metadata } from "next";
import AccountPage from "@/components/accounts/AccountPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Account", description: describePage("One of your accounts and its transactions.") };

export default async function Page({ params }: PageProps<"/accounts/[id]">) {
  return <AccountPage accountId={(await params).id} />;
}
