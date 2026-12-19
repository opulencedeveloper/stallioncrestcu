import type { Metadata } from "next";
import NotificationDetailPage from "@/components/notifications/NotificationDetailPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Notification", description: describePage("One of your notifications.") };

export default async function Page({ params }: PageProps<"/notifications/[id]">) {
  return <NotificationDetailPage id={(await params).id} />;
}
