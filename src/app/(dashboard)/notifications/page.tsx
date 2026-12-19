import type { Metadata } from "next";
import NotificationsPage from "@/components/notifications/NotificationsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Notifications", description: describePage("Everything Stallion Crest told you, newest first.") };

export default function Page() {
  return <NotificationsPage />;
}
