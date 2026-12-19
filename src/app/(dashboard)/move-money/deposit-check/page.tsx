import type { Metadata } from "next";
import DepositCheckPage from "@/components/check-deposits/DepositCheckPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Deposit a check", description: describePage("Deposit the sample check with two photos.") };

export default function Page() {
  return <DepositCheckPage />;
}
