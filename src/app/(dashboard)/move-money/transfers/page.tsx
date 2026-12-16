import type { Metadata } from "next";
import TransfersPage from "@/components/transfers/TransfersPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Your transfers", description: describePage("Everything you moved, sent or brought.") };

export default function Page() {
  return <TransfersPage />;
}
