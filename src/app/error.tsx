"use client";

import ErrorMessage from "@/components/layout/ErrorMessage";

// A page that failed to render. Inside the root layout, so it carries the
// footer line. The error itself is never shown.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorMessage onRetry={retry} />;
}
