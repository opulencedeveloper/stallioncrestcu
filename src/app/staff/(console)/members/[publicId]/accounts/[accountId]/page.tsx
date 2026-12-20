import type { Metadata } from "next";
import StaffAccountPage from "@/components/staff/members/StaffAccountPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Member account", description: describePage("One account of a member, read only.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/accounts/[accountId]">) {
  const { publicId, accountId } = await params;
  return <StaffAccountPage memberId={publicId} accountId={accountId} />;
}
