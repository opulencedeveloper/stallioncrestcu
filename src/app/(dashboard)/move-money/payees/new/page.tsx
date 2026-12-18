import type { Metadata } from "next";
import AddPayeePage from "@/components/payees/AddPayeePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Add a payee", description: describePage("Add a payee to pay bills to.") };

export default function Page() {
  return <AddPayeePage />;
}
