import type { Metadata } from "next";
import SchedulePage from "@/components/schedules/SchedulePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Schedule", description: describePage("One of your schedules and its dates.") };

export default async function Page({ params }: PageProps<"/move-money/schedules/[id]">) {
  return <SchedulePage id={(await params).id} />;
}
