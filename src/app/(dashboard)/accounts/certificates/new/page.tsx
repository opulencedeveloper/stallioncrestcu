import type { Metadata } from "next";
import OpenCertificatePage from "@/components/certificates/OpenCertificatePage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Open a certificate", description: describePage("Open a 12-month share certificate from your checking or savings.") };

export default function Page() {
  return <OpenCertificatePage />;
}
