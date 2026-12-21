import type { Metadata } from "next";
import NotificationsPage from "@/components/notifications/NotificationsPage";
import { describePage } from "@/resources/layout";
import { BRAND } from "@/constants/brand";

export const metadata: Metadata = { title: "Notifications", description: describePage(`Everything ${BRAND.NAME} told you, newest first.`) };

export default function Page() {
  return <NotificationsPage />;
}
