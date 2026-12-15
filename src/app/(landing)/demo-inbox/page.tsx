import type { Metadata } from "next";
import DemoInbox from "@/components/demo-inbox/DemoInbox";

export const metadata: Metadata = {
  title: "Demo inbox",
  description: "Demo project. Messages for sign-ups started in this browser; no real email is sent.",
};

export default function DemoInboxPage() {
  return <DemoInbox />;
}
