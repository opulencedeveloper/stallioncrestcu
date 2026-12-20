import type { Metadata } from "next";
import PlaceHoldPage from "@/components/staff/members/PlaceHoldPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Place a hold", description: describePage("Place a hold on a member's account.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/holds/new">) {
  return <PlaceHoldPage memberId={(await params).publicId} />;
}
