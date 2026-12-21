import type { Metadata } from "next";
import YourDetailsPage from "@/components/member-details/YourDetailsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Your details", description: describePage("The details of your Stallion Crest membership.") };

export default function Page() {
  return <YourDetailsPage />;
}
