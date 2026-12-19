import type { Metadata } from "next";
import CardsPage from "@/components/cards/CardsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Cards", description: describePage("Your debit card: freeze it, set its PIN or report it lost.") };

export default function Page() {
  return <CardsPage />;
}
