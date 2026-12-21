import type { Metadata } from "next";
import YourDetailsPage from "@/components/member-details/YourDetailsPage";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Your details", description: describePage(`The details of your ${BRAND.NAME} membership.`) };

export default function Page() {
  return <YourDetailsPage />;
}
