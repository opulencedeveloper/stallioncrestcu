import type { Metadata } from "next";
import DemoInbox from "@/components/demo-inbox/DemoInbox";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = {
  title: "Inbox",
  description: describePage("Messages for this browser. No real email is sent."),
};

export default function DemoInboxPage() {
  return <DemoInbox />;
}
