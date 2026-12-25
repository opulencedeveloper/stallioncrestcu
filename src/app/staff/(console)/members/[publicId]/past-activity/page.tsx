import type { Metadata } from "next";
import { Suspense } from "react";
import PastActivityPage from "@/components/staff/members/PastActivityPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Add past activity", description: describePage("Add past activity to a member's history.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/past-activity">) {
  const { publicId } = await params;
  return (
    <Suspense>
      <PastActivityPage memberId={publicId} />
    </Suspense>
  );
}
