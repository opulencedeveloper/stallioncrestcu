import type { Metadata } from "next";
import { Suspense } from "react";
import CashFormPage from "@/components/staff/cash/CashFormPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Cash at the counter", description: describePage("Deposit or withdraw cash for a member.") };

export default async function Page({ params }: PageProps<"/staff/members/[publicId]/cash/new">) {
  const { publicId } = await params;
  return (
    <Suspense>
      <CashFormPage memberId={publicId} />
    </Suspense>
  );
}
