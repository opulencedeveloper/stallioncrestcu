import AuthShell from "@/components/layout/auth/AuthShell";
import LiveChat from "@/components/shared/LiveChat";

// The member sign-in, sign-up and code pages: no public footer (owner,
// 2026-12-25); the footer line comes from the root layout, as on every page.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <AuthShell>{children}</AuthShell>
      <LiveChat />
    </>
  );
}
