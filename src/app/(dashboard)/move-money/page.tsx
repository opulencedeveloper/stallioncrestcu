import type { Metadata } from "next";
import MoveMoneyPage from "@/components/transfers/MoveMoneyPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Move money", description: describePage("Move money between your accounts or to another member.") };

export default function Page() {
  return <MoveMoneyPage />;
}
