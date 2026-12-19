import type { Metadata } from "next";
import CheckDepositPage from "@/components/check-deposits/CheckDepositPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Check deposit", description: describePage("One check deposit and its steps.") };

export default async function Page({ params }: PageProps<"/move-money/check-deposits/[id]">) {
  return <CheckDepositPage depositId={(await params).id} />;
}
