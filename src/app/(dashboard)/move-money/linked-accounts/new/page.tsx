import type { Metadata } from "next";
import LinkAccountPage from "@/components/transfers/LinkAccountPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Link an account", description: describePage("Link an account at another bank.") };

export default function Page() {
  return <LinkAccountPage />;
}
