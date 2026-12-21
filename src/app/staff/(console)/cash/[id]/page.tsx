import type { Metadata } from "next";
import CashRequestPage from "@/components/staff/cash/CashRequestPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Cash request", description: describePage("One cash deposit or withdrawal at the counter.") };

export default async function Page({ params }: PageProps<"/staff/cash/[id]">) {
  return <CashRequestPage requestId={(await params).id} />;
}
