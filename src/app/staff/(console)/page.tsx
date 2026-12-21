import type { Metadata } from "next";
import StaffHome from "@/components/staff/StaffHome";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Staff home", description: describePage(`${BRAND.NAME} staff console.`) };

export default function StaffHomePage() {
  return <StaffHome />;
}
