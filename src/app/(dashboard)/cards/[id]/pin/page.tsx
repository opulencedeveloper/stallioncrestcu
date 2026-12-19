import type { Metadata } from "next";
import PinPage from "@/components/cards/PinPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Card PIN", description: describePage("Set or change your debit card's PIN.") };

export default async function Page({ params }: PageProps<"/cards/[id]/pin">) {
  return <PinPage id={(await params).id} />;
}
