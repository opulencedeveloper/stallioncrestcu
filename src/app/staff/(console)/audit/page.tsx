import type { Metadata } from "next";
import { Suspense } from "react";
import AuditLogPage from "@/components/staff/audit/AuditLogPage";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = { title: "Audit log", description: describePage("Who did what, when and from where.") };

export default function Page() {
  return (
    <Suspense>
      <AuditLogPage />
    </Suspense>
  );
}
