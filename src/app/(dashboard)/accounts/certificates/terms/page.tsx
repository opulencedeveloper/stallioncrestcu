import type { Metadata } from "next";
import CertificateTermsPage from "@/components/certificates/CertificateTermsPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Certificate terms", description: describePage("The terms of a 12-month share certificate.") };

export default function Page() {
  return <CertificateTermsPage />;
}
