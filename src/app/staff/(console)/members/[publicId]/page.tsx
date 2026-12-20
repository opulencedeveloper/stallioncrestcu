import type { Metadata } from "next";
import StaffMemberPage from "@/components/staff/members/StaffMemberPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Member", description: describePage("One member, read only.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]">) {
  return <StaffMemberPage memberId={(await params).publicId} />;
}
