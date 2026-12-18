import type { Metadata } from "next";
import PayeesPage from "@/components/payees/PayeesPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Payees", description: describePage("Who you pay bills to.") };

export default function Page() {
  return <PayeesPage />;
}
