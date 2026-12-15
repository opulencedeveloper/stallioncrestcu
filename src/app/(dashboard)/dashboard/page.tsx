import type { Metadata } from "next";
import MemberHome from "@/components/dashboard/MemberHome";

export const metadata: Metadata = { title: "Home", description: "Demo project. Your Stallion Crest (demo) home." };

export default function DashboardPage() {
  return <MemberHome />;
}
