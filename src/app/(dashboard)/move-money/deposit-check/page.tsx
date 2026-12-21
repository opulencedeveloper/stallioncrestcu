import type { Metadata } from "next";
import DepositCheckPage from "@/components/check-deposits/DepositCheckPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Deposit a check", description: describePage("Get a check in the app and deposit it.") };

export default function Page() {
  return <DepositCheckPage />;
}
