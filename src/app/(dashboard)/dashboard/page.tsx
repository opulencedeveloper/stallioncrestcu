import type { Metadata } from "next";
import MemberHome from "@/components/dashboard/MemberHome";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Home", description: describePage("Your Stallion Crest home.") };

export default function DashboardPage() {
  return <MemberHome />;
}
