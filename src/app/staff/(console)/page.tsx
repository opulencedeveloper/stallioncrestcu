import type { Metadata } from "next";
import StaffHome from "@/components/staff/StaffHome";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Staff home", description: describePage("Stallion Crest staff console.") };

export default function StaffHomePage() {
  return <StaffHome />;
}
