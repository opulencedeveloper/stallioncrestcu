import AuthShell from "@/components/layout/auth/AuthShell";

// The staff sign-in and two-factor pages: no public footer (owner,
// 2026-12-25); the footer line comes from the root layout, as on every page.
export default function StaffAuthLayout({ children }: LayoutProps<"/staff">) {
  return <AuthShell>{children}</AuthShell>;
}
