import type { Metadata } from "next";
import StaffHome from "@/components/staff/StaffHome";

export const metadata: Metadata = { title: "Staff home", description: "Demo project. Stallion Crest (demo) staff console." };

export default function StaffHomePage() {
  return <StaffHome />;
}
