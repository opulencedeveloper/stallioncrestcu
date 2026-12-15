import type { Metadata } from "next";
import StatementsPage from "@/components/statements/StatementsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Statements", description: describePage("The monthly statements of one of your accounts.") };

export default async function Page({ params }: PageProps<"/accounts/[id]/statements">) {
  return <StatementsPage accountId={(await params).id} />;
}
