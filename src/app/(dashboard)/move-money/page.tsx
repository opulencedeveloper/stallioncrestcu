import type { Metadata } from "next";
import MoveMoneyPage from "@/components/transfers/MoveMoneyPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Move money", description: describePage("Move money between your accounts, to another member, or to and from another bank.") };

export default function Page() {
  return <MoveMoneyPage />;
}
