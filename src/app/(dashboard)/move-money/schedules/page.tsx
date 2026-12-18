import type { Metadata } from "next";
import SchedulesPage from "@/components/schedules/SchedulesPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Schedules", description: describePage("Your scheduled and repeating transfers and payments.") };

export default function Page() {
  return <SchedulesPage />;
}
