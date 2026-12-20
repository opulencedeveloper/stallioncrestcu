import type { Metadata } from "next";
import { Suspense } from "react";
import StaffMembersPage from "@/components/staff/members/StaffMembersPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Members", description: describePage("Find a member.") };

export default function Page() {
  return (
    <Suspense>
      <StaffMembersPage />
    </Suspense>
  );
}
