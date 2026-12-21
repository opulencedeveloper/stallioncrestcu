import type { Metadata } from "next";
import MemberHome from "@/components/dashboard/MemberHome";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Home", description: describePage(`Your ${BRAND.NAME} home.`) };

export default function DashboardPage() {
  return <MemberHome />;
}
