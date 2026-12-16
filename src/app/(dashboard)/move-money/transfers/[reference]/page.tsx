import type { Metadata } from "next";
import TransferPage from "@/components/transfers/TransferPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Transfer", description: describePage("One of your transfers and its steps.") };

export default async function Page({ params }: PageProps<"/move-money/transfers/[reference]">) {
  return <TransferPage reference={(await params).reference} />;
}
