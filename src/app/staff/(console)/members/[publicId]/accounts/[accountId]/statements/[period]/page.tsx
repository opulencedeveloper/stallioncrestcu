import type { Metadata } from "next";
import StaffStatementPage from "@/components/staff/members/StaffStatementPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Member statement", description: describePage("One monthly statement of a member's account.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/accounts/[accountId]/statements/[period]">) {
  const { publicId, accountId, period } = await params;
  return <StaffStatementPage memberId={publicId} accountId={accountId} period={period} />;
}
