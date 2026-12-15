import type { Metadata } from "next";
import StatementPage from "@/components/statements/StatementPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Statement", description: describePage("One monthly statement of one of your accounts.") };

export default async function Page({ params }: PageProps<"/accounts/[id]/statements/[period]">) {
  const { id, period } = await params;
  return <StatementPage accountId={id} period={period} />;
}
