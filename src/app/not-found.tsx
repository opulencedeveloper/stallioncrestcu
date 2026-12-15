import type { Metadata } from "next";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import PublicHeader from "@/components/layout/landing/PublicHeader";
import { describePage } from "@/resources/layout";

export const metadata: Metadata = {
  title: "Page not found",
  description: describePage("There is no page at this address."),
};

// Any unknown address. Rendered inside the root layout, so it carries the
// footer line; Next.js's built-in page also breaks our CSP (it
// writes a <style> element without a nonce).
export default function NotFound() {
  return (
    <>
      <PublicHeader />
      <NotFoundMessage />
    </>
  );
}
