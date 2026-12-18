import type { Metadata } from "next";
import ChangeSchedulePage from "@/components/schedules/ChangeSchedulePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Change the schedule", description: describePage("Change the amount, the next date or the end of a schedule.") };

export default async function Page({ params }: PageProps<"/move-money/schedules/[id]/change">) {
  return <ChangeSchedulePage id={(await params).id} />;
}
