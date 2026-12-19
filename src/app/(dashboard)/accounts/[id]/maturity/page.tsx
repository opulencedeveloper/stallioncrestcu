import type { Metadata } from "next";
import MaturityChoicePage from "@/components/certificates/MaturityChoicePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "At maturity", description: describePage("What happens when your certificate matures.") };

export default async function Page({ params }: PageProps<"/accounts/[id]/maturity">) {
  return <MaturityChoicePage accountId={(await params).id} />;
}
